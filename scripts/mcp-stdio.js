// Runs the MCP server on its own, so any MCP client can use the tools.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "../lib/server.js";
import { createStore } from "../lib/store.js";
await createServer(createStore()).connect(new StdioServerTransport());
