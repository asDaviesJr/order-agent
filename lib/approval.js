// A proposal is signed by the server. A person approves it, the server checks it again, and only then does the order change.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { FIXES, checkFix } from "./fixes.js";

const SECRET = process.env.SIGNING_SECRET || randomBytes(32).toString("hex");
const TEN_MINUTES = 10 * 60 * 1000;
const sign = (p) => createHmac("sha256", SECRET).update(JSON.stringify([p.orderId, p.action, p.reason, p.version, p.expires])).digest("hex");

export function seal({ orderId, action, reason, version }, now = Date.now()) {
  const p = { orderId, action, reason, version, expires: now + TEN_MINUTES };
  return { ...p, signature: sign(p) };
}

export function decide(store, proposal, approved, audit, now = Date.now()) {
  const given = Buffer.from(String(proposal?.signature ?? "")), real = Buffer.from(sign(proposal ?? {}));
  const refuse = (why) => { audit.add("server", "refused", { why }); return { changed: false, why }; };
  if (given.length !== real.length || !timingSafeEqual(given, real)) return refuse("This proposal was altered or did not come from this server.");
  if (now > proposal.expires) return refuse("This proposal is older than ten minutes. Run the agent again.");
  const { orderId, action, version } = proposal, before = store.order(orderId);
  if (approved !== true) { audit.add("person", "rejected", { orderId, action }); return { changed: false, why: "A person rejected the fix. Nothing changed.", before }; }
  if (before.version !== version) return refuse("The order changed after this was proposed. Run the agent again.");
  const problem = checkFix(store, orderId, action);
  if (problem) return refuse(problem);
  audit.add("person", "approved", { orderId, action });
  const after = store.update(orderId, FIXES[action].change(store, orderId));
  audit.add("server", "changed order", { orderId, action, version: after.version });
  return { changed: true, before, after };
}

export function createAudit(write = () => {}) {
  const lines = [];
  return { lines, add(who, what, detail = {}) { const line = { at: new Date().toISOString(), who, what, ...detail }; lines.push(line); write(line); } };
}
