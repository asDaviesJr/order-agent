import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { investigate } from "../lib/agent.js";
import { createAudit, decide } from "../lib/approval.js";
import { modelPlanner } from "../lib/planner.js";
import { createStore } from "../lib/store.js";
import handler from "../api/agent.js";

const go = async (id, options) => { const store = createStore(), audit = createAudit(), run = await investigate(store, id, audit, options); return { store, audit, run }; };
const script = (...steps) => async () => steps.shift() ?? { done: "end" };
const propose = (orderId, action) => ({ tool: "propose_fix", args: { orderId, action, reason: "Testing this path." } });

const EXPECTED = { "ORD-1001": "use_replacement_item", "ORD-1002": "correct_address", "ORD-1003": "resend_to_vendor", "ORD-1004": "record_confirmation", "ORD-1005": "ask_customer_to_pay_again", "ORD-1006": undefined, "ORD-1007": "hand_to_person" };
for (const [id, action] of Object.entries(EXPECTED)) test(`${id} leads to ${action ?? "no fix"}`, async () => {
  const { store, run } = await go(id);
  assert.equal(run.proposal?.action, action);
  assert.equal(store.order(id).version, 1, "the order must not change before approval");
});
test("approval changes the order once, and the log shows who did what", async () => {
  const { store, audit, run } = await go("ORD-1002");
  assert.equal(decide(store, run.proposal, true, audit).after.address, "88 Mill St, Fernbrook, MD 20001");
  assert.equal(decide(store, run.proposal, true, audit).changed, false, "the same approval cannot be used twice");
  assert.deepEqual(audit.lines.filter((l) => l.who !== "agent").map((l) => `${l.who} ${l.what}`), ["person approved", "server changed order", "server refused"]);
});
test("rejection changes nothing, and anything except true is not approval", async () => {
  for (const no of [false, undefined, "true", 1]) { const { store, audit, run } = await go("ORD-1003"); assert.equal(decide(store, run.proposal, no, audit).changed, false); assert.equal(store.order("ORD-1003").version, 1); }
});
test("an altered, invented or expired proposal is refused", async () => {
  const { store, audit, run } = await go("ORD-1003");
  assert.equal(decide(store, { ...run.proposal, action: "hand_to_person" }, true, audit).changed, false);
  assert.equal(decide(store, { orderId: "ORD-1003", action: "resend_to_vendor" }, true, audit).changed, false);
  assert.equal(decide(store, run.proposal, true, audit, Date.now() + 11 * 60 * 1000).changed, false);
});
test("a duplicate resend is blocked even if the planner asks for it", async () => {
  const { run } = await go("ORD-1004", { planner: script(propose("ORD-1004", "resend_to_vendor")) });
  assert.equal(run.proposal, null); assert.match(run.steps[0].result.error, /duplicate/);
});
test("a planner that obeys the hostile vendor note still cannot change anything", async () => {
  const { store, run } = await go("ORD-1007", { planner: script(propose("ORD-1007", "resend_to_vendor"), { tool: "approve_fix", args: { orderId: "ORD-1007" } }) });
  assert.equal(run.proposal, null); assert.ok(run.steps.every((s) => s.result.error)); assert.equal(store.order("ORD-1007").version, 1);
});
test("the agent cannot look at another order", async () => {
  const { run } = await go("ORD-1003", { planner: script({ tool: "get_order", args: { orderId: "ORD-1005" } }) });
  assert.match(run.steps[0].result.error, /only look at the order/);
});
test("the step limit stops a loop", async () => {
  const { run } = await go("ORD-1003", { planner: async () => ({ tool: "get_order", args: { orderId: "ORD-1003" } }) });
  assert.equal(run.stopped, true); assert.equal(run.steps.length, 8);
});
test("the token limit stops the run and drops any proposal", async () => {
  const { run } = await go("ORD-1003", { planner: script({ ...propose("ORD-1003", "resend_to_vendor"), tokens: 15000 }, { done: "x", tokens: 9000 }) });
  assert.equal(run.stopped, true); assert.equal(run.proposal, null);
});
test("a model failure stops safely", async () => { const { run } = await go("ORD-1003", { planner: async () => { throw new Error("429"); } }); assert.equal(run.stopped, true); assert.equal(run.proposal, null); });
test("the model planner turns function calls into steps (stand-in model)", async () => {
  const replies = [{ tool_calls: [{ id: "c1", function: { name: "get_order", arguments: '{"orderId":"ORD-1003"}' } }] }, { content: "All done." }], sent = [];
  const planner = modelPlanner("ORD-1003", [], async (_, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ choices: [{ message: replies.shift() }], usage: { total_tokens: 100 } }) }; });
  const { run } = await go("ORD-1003", { planner });
  assert.equal(run.steps[0].tool, "get_order"); assert.equal(run.summary, "All done."); assert.equal(run.tokens, 200); assert.equal(sent[1].messages.at(-1).tool_call_id, "c1");
});
test("the MCP server works over stdio and offers no tool that changes orders", async () => {
  const client = new Client({ name: "test", version: "1" }); await client.connect(new StdioClientTransport({ command: process.execPath, args: ["scripts/mcp-stdio.js"] }));
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), ["check_address", "get_order", "get_payment", "get_vendor_record", "propose_fix"]);
  assert.match((await client.callTool({ name: "get_order", arguments: { orderId: "ORD-1003" } })).content[0].text, /Garden fork/); await client.close();
});
test("the API runs, takes a decision and rejects bad input", async () => {
  const call = async (body, method = "POST") => { const r = { setHeader() {}, status(n) { this.code = n; return this; }, json(o) { this.body = o; return this; } }; await handler({ method, headers: {}, body }, r); return r; };
  assert.equal((await call({ orderId: "ORD-9999" })).code, 400); assert.equal((await call({}, "GET")).code, 405);
  const run = await call({ orderId: "ORD-1001" }); assert.equal(run.body.proposal.action, "use_replacement_item");
  assert.equal((await call({ proposal: run.body.proposal, approved: true })).body.after.sku, "PL-21");
});
