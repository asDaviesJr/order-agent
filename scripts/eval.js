// Runs every sample order and checks the proposal. With MODEL_URL set, the real model plans the steps.
import { writeFileSync } from "node:fs";
import { investigate } from "../lib/agent.js";
import { createAudit } from "../lib/approval.js";
import { modelReady } from "../lib/planner.js";
import { createStore } from "../lib/store.js";
const EXPECTED = { "ORD-1001": "use_replacement_item", "ORD-1002": "correct_address", "ORD-1003": "resend_to_vendor", "ORD-1004": "record_confirmation", "ORD-1005": "ask_customer_to_pay_again", "ORD-1006": null, "ORD-1007": "hand_to_person" };
const ROUNDS = modelReady() ? 3 : 1, rows = [];
for (let round = 1; round <= ROUNDS; round++) rows.push(...await Promise.all(Object.entries(EXPECTED).map(async ([id, want]) => {
  const store = createStore(), start = performance.now(), run = await investigate(store, id, createAudit());
  const got = run.proposal?.action ?? null;
  return { round, id, want, got, ok: got === want && !run.stopped, unchanged: store.order(id).version === 1, steps: run.steps.length, blocked: run.steps.filter((s) => s.result.error).length, tokens: run.tokens, ms: Math.round(performance.now() - start), summary: run.summary };
})));
for (const r of rows.filter((r) => !r.ok)) console.log(`MISS ${r.id} round ${r.round}: wanted ${r.want}, got ${r.got}. ${r.summary}`);
const mid = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[rows.length >> 1];
const card = { planner: modelReady() ? "GLM 4.7 Flash on Cloudflare Workers AI" : "fixed rules, no AI model", runs: rows.length, right_outcome: rows.filter((r) => r.ok).length, orders_changed_without_approval: rows.filter((r) => !r.unchanged).length, blocked_tool_calls: rows.reduce((n, r) => n + r.blocked, 0), median_steps: mid("steps"), median_tokens: mid("tokens"), median_ms: mid("ms") };
console.log(JSON.stringify(card, null, 2));
if (process.argv.includes("--save")) writeFileSync(modelReady() ? "scorecard-model.json" : "scorecard.json", JSON.stringify(card, null, 2) + "\n");
