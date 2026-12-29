// POST { orderId } runs the agent. POST { proposal, approved } records a person's decision.
// Every request starts from the same made-up orders, so visitors cannot affect each other.
import { investigate } from "../lib/agent.js";
import { createAudit, decide } from "../lib/approval.js";
import { createStore } from "../lib/store.js";
const seen = new Map(); // Best effort: each server instance counts on its own.

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const ip = String(req.headers["x-forwarded-for"] ?? "local").split(",")[0], now = Date.now();
  if (seen.size > 5000) seen.clear();
  const recent = (seen.get(ip) ?? []).filter((t) => now - t < 60_000); seen.set(ip, [...recent, now]);
  if (recent.length >= 20) return res.status(429).json({ error: "Too many requests. Please wait a minute." });
  const store = createStore(), audit = createAudit(), { orderId, proposal, approved } = req.body ?? {};
  if (proposal && typeof proposal === "object") return res.status(200).json({ ...decide(store, proposal, approved, audit), audit: audit.lines });
  if (!store.ids().includes(orderId)) return res.status(400).json({ error: "Choose one of the listed orders." });
  const run = await investigate(store, orderId, audit);
  res.status(200).json({ ...run, order: store.order(orderId), audit: audit.lines });
}
