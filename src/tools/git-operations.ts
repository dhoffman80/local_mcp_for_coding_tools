import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { exec } from "child_process";
import { promisify } from "util";
import * as path from "path";

const execAsync = promisify(exec);

async function git(args: string, cwd?: string): Promise<string> {
  const workDir = cwd ? path.resolve(cwd) : process.cwd();
  const { stdout } = await execAsync(`git ${args}`, {
    cwd: workDir,
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout.trim();
}

export function registerGitOperations(server: McpServer) {
  server.tool(
    "git_status",
    "Show the working tree status (modified, staged, untracked files).",
    {
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ cwd }) => {
      const output = await git("status --short", cwd);
      return { content: [{ type: "text" as const, text: output || "(clean working tree)" }] };
    }
  );

  server.tool(
    "git_diff",
    "Show changes between commits, working tree, etc.",
    {
      target: z.string().optional().describe("Diff target (e.g., HEAD, branch name, commit SHA). Defaults to unstaged changes."),
      staged: z.boolean().optional().describe("Show staged changes (--cached)"),
      file: z.string().optional().describe("Limit diff to a specific file"),
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ target, staged, file, cwd }) => {
      const parts = ["diff"];
      if (staged) parts.push("--cached");
      if (target) parts.push(target);
      if (file) parts.push("--", file);
      const output = await git(parts.join(" "), cwd);
      return { content: [{ type: "text" as const, text: output || "(no differences)" }] };
    }
  );

  server.tool(
    "git_log",
    "Show commit history.",
    {
      count: z.number().optional().describe("Number of commits to show (default: 10)"),
      oneline: z.boolean().optional().describe("One-line format (default: true)"),
      branch: z.string().optional().describe("Branch to show log for"),
      file: z.string().optional().describe("Show history for a specific file"),
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ count, oneline, branch, file, cwd }) => {
      const n = count ?? 10;
      const format = (oneline ?? true) ? "--oneline" : "--format=medium";
      const parts = ["log", format, `-n ${n}`];
      if (branch) parts.push(branch);
      if (file) parts.push("--", file);
      const output = await git(parts.join(" "), cwd);
      return { content: [{ type: "text" as const, text: output || "(no commits)" }] };
    }
  );

  server.tool(
    "git_commit",
    "Stage files and create a commit.",
    {
      message: z.string().describe("Commit message"),
      files: z.array(z.string()).optional().describe("Files to stage (default: all modified)"),
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ message, files, cwd }) => {
      if (files && files.length > 0) {
        await git(`add ${files.map((f) => `"${f}"`).join(" ")}`, cwd);
      } else {
        await git("add -A", cwd);
      }
      const output = await git(`commit -m "${message.replace(/"/g, '\\"')}"`, cwd);
      return { content: [{ type: "text" as const, text: output }] };
    }
  );

  server.tool(
    "git_branch",
    "List, create, or switch branches.",
    {
      action: z.enum(["list", "create", "switch", "delete"]).describe("Branch action"),
      name: z.string().optional().describe("Branch name (required for create/switch/delete)"),
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ action, name, cwd }) => {
      switch (action) {
        case "list": {
          const output = await git("branch -a", cwd);
          return { content: [{ type: "text" as const, text: output }] };
        }
        case "create": {
          if (!name) return { content: [{ type: "text" as const, text: "Error: branch name required" }], isError: true };
          const output = await git(`checkout -b ${name}`, cwd);
          return { content: [{ type: "text" as const, text: output || `Created and switched to branch ${name}` }] };
        }
        case "switch": {
          if (!name) return { content: [{ type: "text" as const, text: "Error: branch name required" }], isError: true };
          const output = await git(`checkout ${name}`, cwd);
          return { content: [{ type: "text" as const, text: output || `Switched to branch ${name}` }] };
        }
        case "delete": {
          if (!name) return { content: [{ type: "text" as const, text: "Error: branch name required" }], isError: true };
          const output = await git(`branch -d ${name}`, cwd);
          return { content: [{ type: "text" as const, text: output }] };
        }
      }
    }
  );

  server.tool(
    "git_stash",
    "Stash or restore uncommitted changes.",
    {
      action: z.enum(["push", "pop", "list", "drop"]).describe("Stash action"),
      message: z.string().optional().describe("Stash message (for push)"),
      cwd: z.string().optional().describe("Repository path"),
    },
    async ({ action, message, cwd }) => {
      switch (action) {
        case "push": {
          const msg = message ? ` -m "${message}"` : "";
          const output = await git(`stash push${msg}`, cwd);
          return { content: [{ type: "text" as const, text: output }] };
        }
        case "pop": {
          const output = await git("stash pop", cwd);
          return { content: [{ type: "text" as const, text: output }] };
        }
        case "list": {
          const output = await git("stash list", cwd);
          return { content: [{ type: "text" as const, text: output || "(no stashes)" }] };
        }
        case "drop": {
          const output = await git("stash drop", cwd);
          return { content: [{ type: "text" as const, text: output }] };
        }
      }
    }
  );
}
