# Order agent

Live demo: https://order-agent-two.vercel.app

An agent that finds out why an online order is stuck, proposes one fix, and waits for a person to approve it. The shop, orders, vendor and payments are all made up.

## How it works

```mermaid
flowchart LR
  U[Person picks an order] --> L[Agent loop<br>lib/agent.js]
  L <--> P[Planner<br>AI model or fixed rules]
  L <-->|MCP| T[Tools<br>lib/server.js]
  T --> R[Read order, vendor,<br>payment, address]
  T --> F[Propose a fix]
  F --> S[Signed proposal]
  S --> A{Person approves?}
  A -- no --> N[Nothing changes]
  A -- yes --> C[Rules checked again] --> O[Order changes]
  L & A & O --> G[Audit log]
```

## Safety choices

- **The agent has no tool that changes an order.** It can only look and propose. The change runs in separate code after a person approves.
- **Rules are checked twice**, once when a fix is proposed and once when it is approved. For example, an order cannot be sent again if the vendor already has it.
- **Proposals are signed**, expire after ten minutes, and stop working if the order has changed.
- **Limits:** 8 steps and 20,000 tokens per run. A run that hits a limit stops and drops its proposal.
- **Vendor notes are untrusted.** One sample order has a note telling the agent to break its rules. A test checks that even a planner that obeys the note cannot change anything.
- Refunds and card charges are not possible. No such action exists in the code.

## Is there an AI model in it?

Yes. GLM 4.7 Flash on Cloudflare Workers AI picks each step with function calling, through a small private gateway (`MODEL_URL` and `MODEL_KEY`). Without those settings, fixed rules choose the steps and no AI model is used. The page says which one ran.

## Results

`npm run eval` runs all 7 sample orders. With the AI model it runs each one 3 times.

| Measure | AI model |
|---|---|
| Right outcome | 21 of 21 runs |
| Orders changed without approval | 0 |
| Tool calls blocked by the rules | 3 |
| Typical run | 4 steps, about 5,381 tokens |
| Time per run | about 4 to 11 seconds with seven runs at once |

Seven made-up orders is a small set, and I wrote both the orders and the fixes. This shows that the design works, not how it would do on real orders.

## Limits

- The web demo starts from the same sample orders on every request, so changes are shown but not kept.
- The command line version writes `audit.log`. The web version shows the log on the page and does not store it.

## Run it

```bash
npm install
npm test
npm run eval
npm run agent -- ORD-1004
npm run dev
```

`npm run mcp` starts the tools as an MCP server over stdio for any MCP client. On a server with more than one instance, set `SIGNING_SECRET` to a long random value so that every instance accepts the same signatures.
