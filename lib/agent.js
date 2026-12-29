// The agent loop: ask the planner for a step, run it through MCP, record it, stop at the limits.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./server.js";
import { modelPlanner, modelReady, rulePlanner } from "./planner.js";

export const LIMITS = { steps: 8, tokens: 20000 };

export async function investigate(store, orderId, audit, { planner, limits = LIMITS } = {}) {
  let proposal = null, tokens = 0;
  const server = createServer(store, { onProposal: (p) => { proposal ??= p; } });
  const client = new Client({ name: "order-agent", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const finish = (summary, stopped = false) => { audit.add("agent", stopped ? "stopped" : "finished", { summary, tokens }); return { summary, stopped, proposal: stopped ? null : proposal, steps: seen, tokens, planner: planner ? "custom" : modelReady() ? "model" : "rules" }; };
  const seen = [];
  try {
    const { tools } = await client.listTools();
    const plan = planner ?? (modelReady() ? modelPlanner(orderId, tools) : rulePlanner(orderId));
    for (;;) {
      const step = await plan(seen);
      tokens += step.tokens ?? 0;
      if (tokens > limits.tokens) return finish(`Stopped at the limit of ${limits.tokens} tokens. Nothing was changed.`, true);
      if (step.done) return finish(step.done);
      if (seen.length >= limits.steps) return finish(`Stopped at the limit of ${limits.steps} steps. Nothing was changed.`, true);
      // The agent may only work on the order it was given.
      const result = step.args?.orderId !== orderId ? { error: "You may only look at the order you were given." }
        : await client.callTool({ name: step.tool, arguments: step.args }).then((r) => { try { return JSON.parse(r.content[0].text); } catch { return { error: r.content[0].text }; } }, (e) => ({ error: e.message }));
      seen.push({ tool: step.tool, args: step.args, result });
      audit.add("agent", `called ${step.tool}`, { orderId, ...(step.args?.action ? { action: step.args.action } : {}), ok: !result.error });
    }
  } catch (e) { return finish(`Stopped because of an error: ${e.message} Nothing was changed.`, true); }
  finally { await client.close(); }
}
