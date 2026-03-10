import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { exec, spawn } from "child_process";
import { promisify } from "util";
import * as path from "path";

const execAsync = promisify(exec);

export function registerCodeExecution(server: McpServer) {
  server.tool(
    "run_command",
    "Execute a shell command and return its output. Use for build tools, linters, test runners, etc.",
    {
      command: z.string().describe("The shell command to execute"),
      cwd: z.string().optional().describe("Working directory for the command"),
      timeout: z.number().optional().describe("Timeout in milliseconds (default: 30000)"),
    },
    async ({ command, cwd, timeout }) => {
      const workDir = cwd ? path.resolve(cwd) : process.cwd();
      const timeoutMs = timeout ?? 30000;

      try {
        const { stdout, stderr } = await execAsync(command, {
          cwd: workDir,
          timeout: timeoutMs,
          maxBuffer: 10 * 1024 * 1024,
          env: { ...process.env, FORCE_COLOR: "0" },
        });

        const output = [
          stdout ? `stdout:\n${stdout}` : null,
          stderr ? `stderr:\n${stderr}` : null,
        ]
          .filter(Boolean)
          .join("\n\n");

        return { content: [{ type: "text" as const, text: output || "(no output)" }] };
      } catch (error: any) {
        const output = [
          `Exit code: ${error.code ?? "unknown"}`,
          error.stdout ? `stdout:\n${error.stdout}` : null,
          error.stderr ? `stderr:\n${error.stderr}` : null,
          error.killed ? "Process was killed (timeout)" : null,
        ]
          .filter(Boolean)
          .join("\n\n");

        return { content: [{ type: "text" as const, text: output }], isError: true };
      }
    }
  );

  server.tool(
    "run_script",
    "Run a script file (e.g., .sh, .py, .js, .ts) with the appropriate interpreter.",
    {
      path: z.string().describe("Path to the script file"),
      args: z.array(z.string()).optional().describe("Arguments to pass to the script"),
      cwd: z.string().optional().describe("Working directory"),
      timeout: z.number().optional().describe("Timeout in milliseconds (default: 30000)"),
    },
    async ({ path: scriptPath, args, cwd, timeout }) => {
      const resolved = path.resolve(scriptPath);
      const ext = path.extname(resolved);
      const workDir = cwd ? path.resolve(cwd) : path.dirname(resolved);
      const timeoutMs = timeout ?? 30000;

      const interpreters: Record<string, string[]> = {
        ".py": ["python3"],
        ".js": ["node"],
        ".ts": ["npx", "ts-node"],
        ".sh": ["bash"],
        ".rb": ["ruby"],
      };

      const interpreter = interpreters[ext] ?? [];
      const cmd = [...interpreter, resolved, ...(args ?? [])].join(" ");

      try {
        const { stdout, stderr } = await execAsync(cmd, {
          cwd: workDir,
          timeout: timeoutMs,
          maxBuffer: 10 * 1024 * 1024,
        });

        const output = [
          stdout ? `stdout:\n${stdout}` : null,
          stderr ? `stderr:\n${stderr}` : null,
        ]
          .filter(Boolean)
          .join("\n\n");

        return { content: [{ type: "text" as const, text: output || "(no output)" }] };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Exit code: ${error.code}\n${error.stderr || error.message}` }],
          isError: true,
        };
      }
    }
  );
}
