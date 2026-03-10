#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerFileOperations } from "./tools/file-operations.js";
import { registerCodeExecution } from "./tools/code-execution.js";
import { registerGitOperations } from "./tools/git-operations.js";
import { registerCodeSearch } from "./tools/code-search.js";
import { registerProjectInfo } from "./tools/project-info.js";

const server = new McpServer({
  name: "local-dev-tools",
  version: "1.0.0",
});

// Register all tool groups
registerFileOperations(server);
registerCodeExecution(server);
registerGitOperations(server);
registerCodeSearch(server);
registerProjectInfo(server);

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Local Dev Tools MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
