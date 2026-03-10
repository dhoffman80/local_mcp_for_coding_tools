import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as fs from "fs/promises";
import * as path from "path";

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "__pycache__",
  ".venv", "venv", "coverage", ".cache", ".turbo", ".output",
]);

const IGNORE_EXTENSIONS = new Set([
  ".lock", ".png", ".jpg", ".jpeg", ".gif", ".ico", ".woff", ".woff2",
  ".ttf", ".eot", ".svg", ".mp3", ".mp4", ".zip", ".tar", ".gz",
]);

async function walkDir(
  dir: string,
  pattern?: RegExp,
  maxResults = 500
): Promise<string[]> {
  const results: string[] = [];

  async function walk(current: string) {
    if (results.length >= maxResults) return;
    const entries = await fs.readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      if (results.length >= maxResults) return;
      if (entry.name.startsWith(".") && entry.name !== ".gitignore") continue;
      if (IGNORE_DIRS.has(entry.name)) continue;

      const fullPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        if (IGNORE_EXTENSIONS.has(path.extname(entry.name))) continue;
        if (!pattern || pattern.test(entry.name)) {
          results.push(fullPath);
        }
      }
    }
  }

  await walk(dir);
  return results;
}

export function registerCodeSearch(server: McpServer) {
  server.tool(
    "grep",
    "Search file contents for a regex pattern. Returns matching lines with file paths and line numbers.",
    {
      pattern: z.string().describe("Regex pattern to search for"),
      path: z.string().optional().describe("Directory or file to search in (default: cwd)"),
      glob: z.string().optional().describe("File glob pattern to filter (e.g., '*.ts', '*.py')"),
      case_insensitive: z.boolean().optional().describe("Case-insensitive search (default: false)"),
      context_lines: z.number().optional().describe("Number of context lines to show around matches"),
      max_results: z.number().optional().describe("Maximum number of matches to return (default: 100)"),
    },
    async ({ pattern, path: searchPath, glob: globPattern, case_insensitive, context_lines, max_results }) => {
      const dir = searchPath ? path.resolve(searchPath) : process.cwd();
      const maxMatches = max_results ?? 100;
      const ctx = context_lines ?? 0;

      const filePattern = globPattern
        ? new RegExp(globPattern.replace(/\./g, "\\.").replace(/\*/g, ".*"))
        : undefined;

      const files = await walkDir(dir, filePattern, 1000);
      const regex = new RegExp(pattern, case_insensitive ? "gi" : "g");
      const results: string[] = [];

      for (const file of files) {
        if (results.length >= maxMatches) break;
        try {
          const content = await fs.readFile(file, "utf-8");
          const lines = content.split("\n");
          const relPath = path.relative(dir, file);

          for (let i = 0; i < lines.length; i++) {
            if (results.length >= maxMatches) break;
            if (regex.test(lines[i])) {
              regex.lastIndex = 0;
              if (ctx > 0) {
                const start = Math.max(0, i - ctx);
                const end = Math.min(lines.length - 1, i + ctx);
                for (let j = start; j <= end; j++) {
                  const marker = j === i ? ">" : " ";
                  results.push(`${relPath}:${j + 1}${marker} ${lines[j]}`);
                }
                results.push("---");
              } else {
                results.push(`${relPath}:${i + 1}: ${lines[i]}`);
              }
            }
          }
        } catch {
          // skip binary or unreadable files
        }
      }

      return {
        content: [{
          type: "text" as const,
          text: results.length > 0
            ? results.join("\n")
            : `No matches found for pattern "${pattern}"`,
        }],
      };
    }
  );

  server.tool(
    "find_files",
    "Find files by name pattern (glob-like matching).",
    {
      pattern: z.string().describe("File name pattern (e.g., '*.ts', 'test_*', 'package.json')"),
      path: z.string().optional().describe("Directory to search in (default: cwd)"),
      max_results: z.number().optional().describe("Maximum results (default: 100)"),
    },
    async ({ pattern, path: searchPath, max_results }) => {
      const dir = searchPath ? path.resolve(searchPath) : process.cwd();
      const maxResults = max_results ?? 100;
      const regex = new RegExp(
        "^" + pattern.replace(/\./g, "\\.").replace(/\*\*/g, "GLOBSTAR").replace(/\*/g, "[^/]*").replace(/GLOBSTAR/g, ".*") + "$"
      );
      const files = await walkDir(dir, regex, maxResults);
      const relPaths = files.map((f) => path.relative(dir, f));
      return {
        content: [{
          type: "text" as const,
          text: relPaths.length > 0 ? relPaths.join("\n") : `No files matching "${pattern}"`,
        }],
      };
    }
  );

  server.tool(
    "find_definition",
    "Search for a function, class, or variable definition in the codebase.",
    {
      name: z.string().describe("Name of the symbol to find"),
      path: z.string().optional().describe("Directory to search in (default: cwd)"),
      type: z.enum(["function", "class", "variable", "any"]).optional().describe("Type of definition to search for (default: any)"),
    },
    async ({ name, path: searchPath, type: defType }) => {
      const dir = searchPath ? path.resolve(searchPath) : process.cwd();

      // Language-agnostic patterns for common definition forms
      const patterns: Record<string, string[]> = {
        function: [
          `function\\s+${name}\\s*[(<]`,
          `(const|let|var)\\s+${name}\\s*=\\s*(async\\s+)?\\(`,
          `(const|let|var)\\s+${name}\\s*=\\s*(async\\s+)?function`,
          `def\\s+${name}\\s*\\(`,
          `fn\\s+${name}\\s*[(<]`,
          `func\\s+${name}\\s*\\(`,
        ],
        class: [
          `class\\s+${name}[\\s{<]`,
          `interface\\s+${name}[\\s{<]`,
          `type\\s+${name}\\s*=`,
          `struct\\s+${name}[\\s{]`,
          `enum\\s+${name}[\\s{]`,
        ],
        variable: [
          `(const|let|var|export)\\s+${name}\\s*[=:]`,
          `${name}\\s*=\\s*`,
        ],
      };

      const searchType = defType ?? "any";
      const regexPatterns = searchType === "any"
        ? [...patterns.function, ...patterns.class, ...patterns.variable]
        : patterns[searchType] ?? [];

      const combinedRegex = new RegExp(regexPatterns.join("|"));
      const files = await walkDir(dir, undefined, 1000);
      const results: string[] = [];

      for (const file of files) {
        if (results.length >= 50) break;
        try {
          const content = await fs.readFile(file, "utf-8");
          const lines = content.split("\n");
          const relPath = path.relative(dir, file);

          for (let i = 0; i < lines.length; i++) {
            if (combinedRegex.test(lines[i])) {
              results.push(`${relPath}:${i + 1}: ${lines[i].trim()}`);
            }
          }
        } catch {
          // skip
        }
      }

      return {
        content: [{
          type: "text" as const,
          text: results.length > 0
            ? results.join("\n")
            : `No definition found for "${name}"`,
        }],
      };
    }
  );
}
