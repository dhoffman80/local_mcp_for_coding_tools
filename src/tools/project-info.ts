import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as fs from "fs/promises";
import * as path from "path";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export function registerProjectInfo(server: McpServer) {
  server.tool(
    "project_overview",
    "Get a high-level overview of the project: language, framework, structure, dependencies, scripts.",
    {
      path: z.string().optional().describe("Project root path (default: cwd)"),
    },
    async ({ path: projectPath }) => {
      const dir = projectPath ? path.resolve(projectPath) : process.cwd();
      const sections: string[] = [];

      // Check for package.json (Node.js)
      try {
        const pkg = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf-8"));
        sections.push("## Node.js Project");
        sections.push(`Name: ${pkg.name ?? "unknown"}`);
        sections.push(`Version: ${pkg.version ?? "unknown"}`);
        if (pkg.description) sections.push(`Description: ${pkg.description}`);

        if (pkg.scripts && Object.keys(pkg.scripts).length > 0) {
          sections.push("\n### Scripts");
          for (const [name, cmd] of Object.entries(pkg.scripts)) {
            sections.push(`  ${name}: ${cmd}`);
          }
        }

        const allDeps = {
          ...(pkg.dependencies ?? {}),
          ...(pkg.devDependencies ?? {}),
        };
        if (Object.keys(allDeps).length > 0) {
          sections.push("\n### Key Dependencies");
          const notable = Object.keys(allDeps).slice(0, 20);
          for (const dep of notable) {
            sections.push(`  ${dep}: ${allDeps[dep]}`);
          }
          const total = Object.keys(allDeps).length;
          if (total > 20) sections.push(`  ... and ${total - 20} more`);
        }
      } catch {
        // no package.json
      }

      // Check for pyproject.toml / setup.py (Python)
      try {
        const pyproject = await fs.readFile(path.join(dir, "pyproject.toml"), "utf-8");
        sections.push("## Python Project (pyproject.toml found)");
        const nameMatch = pyproject.match(/name\s*=\s*"([^"]+)"/);
        if (nameMatch) sections.push(`Name: ${nameMatch[1]}`);
      } catch {
        try {
          await fs.access(path.join(dir, "setup.py"));
          sections.push("## Python Project (setup.py found)");
        } catch {
          // not python
        }
      }

      // Check for Cargo.toml (Rust)
      try {
        const cargo = await fs.readFile(path.join(dir, "Cargo.toml"), "utf-8");
        sections.push("## Rust Project (Cargo.toml found)");
        const nameMatch = cargo.match(/name\s*=\s*"([^"]+)"/);
        if (nameMatch) sections.push(`Name: ${nameMatch[1]}`);
      } catch {
        // not rust
      }

      // Check for go.mod (Go)
      try {
        const gomod = await fs.readFile(path.join(dir, "go.mod"), "utf-8");
        sections.push("## Go Project");
        const moduleMatch = gomod.match(/module\s+(.+)/);
        if (moduleMatch) sections.push(`Module: ${moduleMatch[1]}`);
      } catch {
        // not go
      }

      // Directory structure (top-level)
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        sections.push("\n## Top-level Structure");
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          if (entry.name.startsWith(".") && entry.name !== ".gitignore" && entry.name !== ".env.example") continue;
          if (entry.name === "node_modules") continue;
          sections.push(`  ${entry.isDirectory() ? "📁" : "📄"} ${entry.name}`);
        }
      } catch {
        // skip
      }

      // Git info
      try {
        const branch = (await execAsync("git rev-parse --abbrev-ref HEAD", { cwd: dir })).stdout.trim();
        const remoteUrl = (await execAsync("git remote get-url origin", { cwd: dir })).stdout.trim();
        sections.push("\n## Git Info");
        sections.push(`Branch: ${branch}`);
        sections.push(`Remote: ${remoteUrl}`);
      } catch {
        // not a git repo
      }

      return {
        content: [{
          type: "text" as const,
          text: sections.length > 0 ? sections.join("\n") : "Could not determine project type.",
        }],
      };
    }
  );

  server.tool(
    "dependency_check",
    "Check for outdated dependencies and potential issues.",
    {
      path: z.string().optional().describe("Project root path (default: cwd)"),
    },
    async ({ path: projectPath }) => {
      const dir = projectPath ? path.resolve(projectPath) : process.cwd();

      try {
        const { stdout } = await execAsync("npm outdated --json 2>/dev/null || true", {
          cwd: dir,
          timeout: 30000,
        });

        if (!stdout.trim() || stdout.trim() === "{}") {
          return { content: [{ type: "text" as const, text: "All dependencies are up to date." }] };
        }

        const outdated = JSON.parse(stdout);
        const lines = ["# Outdated Dependencies\n"];
        for (const [name, info] of Object.entries(outdated) as [string, any][]) {
          lines.push(`${name}: ${info.current ?? "?"} → ${info.wanted ?? "?"} (latest: ${info.latest ?? "?"})`);
        }
        return { content: [{ type: "text" as const, text: lines.join("\n") }] };
      } catch {
        return { content: [{ type: "text" as const, text: "Could not check dependencies." }], isError: true };
      }
    }
  );

  server.tool(
    "scaffold",
    "Generate boilerplate files for common patterns (component, module, test, etc.).",
    {
      type: z.enum(["component", "module", "test", "api-route", "hook"]).describe("Type of scaffold to generate"),
      name: z.string().describe("Name for the generated item"),
      path: z.string().optional().describe("Directory to create the files in"),
      framework: z.enum(["react", "vue", "express", "generic"]).optional().describe("Target framework (default: generic)"),
    },
    async ({ type, name, path: outputPath, framework }) => {
      const dir = outputPath ? path.resolve(outputPath) : process.cwd();
      const fw = framework ?? "generic";
      const createdFiles: string[] = [];

      const templates: Record<string, Record<string, string>> = {
        component: {
          react: `import React from 'react';\n\ninterface ${name}Props {\n  // Define props here\n}\n\nexport function ${name}({ }: ${name}Props) {\n  return (\n    <div>\n      <h1>${name}</h1>\n    </div>\n  );\n}\n`,
          vue: `<template>\n  <div>\n    <h1>${name}</h1>\n  </div>\n</template>\n\n<script setup lang="ts">\n// Define props and logic here\n</script>\n`,
          generic: `export class ${name} {\n  constructor() {\n    // Initialize\n  }\n\n  render() {\n    // Render logic\n  }\n}\n`,
        },
        module: {
          generic: `/**\n * ${name} module\n */\n\nexport function init() {\n  // Module initialization\n}\n`,
        },
        test: {
          generic: `import { describe, it, expect } from 'vitest';\n\ndescribe('${name}', () => {\n  it('should work', () => {\n    expect(true).toBe(true);\n  });\n});\n`,
        },
        "api-route": {
          express: `import { Router, Request, Response } from 'express';\n\nconst router = Router();\n\nrouter.get('/', async (req: Request, res: Response) => {\n  res.json({ message: '${name} endpoint' });\n});\n\nrouter.post('/', async (req: Request, res: Response) => {\n  res.json({ message: 'Created' });\n});\n\nexport default router;\n`,
          generic: `export async function GET(request: Request) {\n  return new Response(JSON.stringify({ message: '${name}' }));\n}\n\nexport async function POST(request: Request) {\n  const body = await request.json();\n  return new Response(JSON.stringify({ message: 'Created' }));\n}\n`,
        },
        hook: {
          react: `import { useState, useEffect } from 'react';\n\nexport function use${name}() {\n  const [state, setState] = useState(null);\n\n  useEffect(() => {\n    // Effect logic\n  }, []);\n\n  return { state };\n}\n`,
          generic: `export function use${name}() {\n  // Hook logic\n  return {};\n}\n`,
        },
      };

      const template = templates[type]?.[fw] ?? templates[type]?.generic ?? `// ${name} ${type}\n`;
      const ext = fw === "vue" ? ".vue" : ".ts";
      const fileName = type === "test" ? `${name}.test${ext}` : `${name}${ext}`;
      const filePath = path.join(dir, fileName);

      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(filePath, template, "utf-8");
      createdFiles.push(filePath);

      return {
        content: [{
          type: "text" as const,
          text: `Created:\n${createdFiles.map((f) => `  ${f}`).join("\n")}`,
        }],
      };
    }
  );
}
