// npm run agent -- ORD-1004
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { investigate } from "../lib/agent.js";
import { createAudit, decide } from "../lib/approval.js";
import { createStore } from "../lib/store.js";
const store = createStore(), id = process.argv[2];
if (!id) { console.log(`Choose an order: ${store.ids().join(", ")}`); process.exit(1); }
const audit = createAudit((line) => appendFileSync("audit.log", JSON.stringify(line) + "\n"));
const run = await investigate(store, id, audit);
console.log(`Planner: ${run.planner === "model" ? "AI model" : "fixed rules, no AI model"}`);
run.steps.forEach((s, i) => console.log(`${i + 1}. ${s.tool} -> ${JSON.stringify(s.result)}`));
console.log(run.summary);
if (run.proposal) {
  console.log(`\nProposed fix: ${run.proposal.action}\nWhy: ${run.proposal.reason}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const yes = (await rl.question("Approve this change? Type yes to approve: ")).trim().toLowerCase() === "yes"; rl.close();
  const r = decide(store, run.proposal, yes, audit); console.log(r.changed ? `Changed: ${r.before.status} -> ${r.after.status}` : r.why);
}
