import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as fs from "fs/promises";
import * as path from "path";

export function registerFileOperations(server: McpServer) {
  server.tool(
    "read_file",
    "Read the contents of a file at the given path. Returns the file content as text.",
    {
      path: z.string().describe("Absolute or relative path to the file"),
      offset: z.number().optional().describe("Line number to start reading from (1-based)"),
      limit: z.number().optional().describe("Maximum number of lines to read"),
    },
    async ({ path: filePath, offset, limit }) => {
      const resolved = path.resolve(filePath);
      const content = await fs.readFile(resolved, "utf-8");

      if (offset || limit) {
        const lines = content.split("\n");
        const start = (offset ?? 1) - 1;
        const end = limit ? start + limit : lines.length;
        const sliced = lines.slice(start, end);
        const numbered = sliced.map((line, i) => `${start + i + 1}\t${line}`).join("\n");
        return { content: [{ type: "text" as const, text: numbered }] };
      }

      const lines = content.split("\n");
      const numbered = lines.map((line, i) => `${i + 1}\t${line}`).join("\n");
      return { content: [{ type: "text" as const, text: numbered }] };
    }
  );

  server.tool(
    "write_file",
    "Write content to a file, creating it if it doesn't exist or overwriting if it does.",
    {
      path: z.string().describe("Absolute or relative path to the file"),
      content: z.string().describe("Content to write to the file"),
    },
    async ({ path: filePath, content }) => {
      const resolved = path.resolve(filePath);
      await fs.mkdir(path.dirname(resolved), { recursive: true });
      await fs.writeFile(resolved, content, "utf-8");
      return { content: [{ type: "text" as const, text: `Written ${content.length} bytes to ${resolved}` }] };
    }
  );

  server.tool(
    "edit_file",
    "Make a targeted edit to a file by replacing an exact string match with new content.",
    {
      path: z.string().describe("Absolute or relative path to the file"),
      old_string: z.string().describe("The exact string to find and replace"),
      new_string: z.string().describe("The replacement string"),
      replace_all: z.boolean().optional().describe("Replace all occurrences (default: false)"),
    },
    async ({ path: filePath, old_string, new_string, replace_all }) => {
      const resolved = path.resolve(filePath);
      const content = await fs.readFile(resolved, "utf-8");

      if (!content.includes(old_string)) {
        return {
          content: [{ type: "text" as const, text: `Error: old_string not found in ${resolved}` }],
          isError: true,
        };
      }

      if (!replace_all) {
        const idx = content.indexOf(old_string);
        const lastIdx = content.lastIndexOf(old_string);
        if (idx !== lastIdx) {
          return {
            content: [{ type: "text" as const, text: `Error: old_string has multiple matches. Use replace_all or provide more context.` }],
            isError: true,
          };
        }
      }

      const updated = replace_all
        ? content.split(old_string).join(new_string)
        : content.replace(old_string, new_string);

      await fs.writeFile(resolved, updated, "utf-8");
      return { content: [{ type: "text" as const, text: `Edited ${resolved}` }] };
    }
  );

  server.tool(
    "list_directory",
    "List files and directories at the given path with type indicators.",
    {
      path: z.string().describe("Absolute or relative path to the directory"),
      recursive: z.boolean().optional().describe("List recursively (default: false)"),
      max_depth: z.number().optional().describe("Max depth for recursive listing (default: 3)"),
    },
    async ({ path: dirPath, recursive, max_depth }) => {
      const resolved = path.resolve(dirPath);
      const maxDepth = max_depth ?? 3;

      async function listDir(dir: string, depth: number): Promise<string[]> {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        const results: string[] = [];

        for (const entry of entries) {
          if (entry.name.startsWith(".") && entry.name !== ".gitignore") continue;
          if (entry.name === "node_modules") continue;

          const rel = path.relative(resolved, path.join(dir, entry.name));
          if (entry.isDirectory()) {
            results.push(`${rel}/`);
            if (recursive && depth < maxDepth) {
              results.push(...(await listDir(path.join(dir, entry.name), depth + 1)));
            }
          } else {
            results.push(rel);
          }
        }
        return results;
      }

      const items = await listDir(resolved, 0);
      return { content: [{ type: "text" as const, text: items.join("\n") || "(empty directory)" }] };
    }
  );

  server.tool(
    "file_info",
    "Get metadata about a file (size, modified date, permissions, type).",
    {
      path: z.string().describe("Absolute or relative path to the file"),
    },
    async ({ path: filePath }) => {
      const resolved = path.resolve(filePath);
      const stats = await fs.stat(resolved);
      const info = [
        `Path: ${resolved}`,
        `Type: ${stats.isDirectory() ? "directory" : stats.isFile() ? "file" : "other"}`,
        `Size: ${stats.size} bytes`,
        `Modified: ${stats.mtime.toISOString()}`,
        `Created: ${stats.birthtime.toISOString()}`,
        `Permissions: ${(stats.mode & 0o777).toString(8)}`,
      ].join("\n");
      return { content: [{ type: "text" as const, text: info }] };
    }
  );
}
