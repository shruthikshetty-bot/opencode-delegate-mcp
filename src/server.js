import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDelegateTask } from "./tools/delegateTask.js";
import { registerGetProjectDetails } from "./tools/getProjectDetails.js";
import { registerGetProjectProgress } from "./tools/getProjectProgress.js";
import { registerListProjects } from "./tools/listProjects.js";
import { registerListSessions } from "./tools/listSessions.js";

export function createServer(config, log) {
  const server = new McpServer({
    name: "opencode-delegate-mcp",
    version: "1.0.0",
  });

  registerListProjects(server, config);
  registerGetProjectDetails(server, config);
  registerGetProjectProgress(server, config);
  registerListSessions(server, config);
  registerDelegateTask(server, config, log);

  return server;
}
