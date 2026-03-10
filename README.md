# local-mcp-dev-tools

A local MCP (Model Context Protocol) server written in TypeScript that provides a full suite of developer tools for AI coding assistants like Claude Code, Cursor, Windsurf, and others.

## Tools Provided

### File Operations
- **read_file** — Read file contents with optional line range
- **write_file** — Create or overwrite files
- **edit_file** — Targeted find-and-replace edits
- **list_directory** — List files/directories with optional recursion
- **file_info** — Get file metadata (size, dates, permissions)

### Code Execution
- **run_command** — Execute shell commands with timeout support
- **run_script** — Run scripts (.py, .js, .ts, .sh, .rb) with auto-detected interpreters

### Git Operations
- **git_status** — Working tree status
- **git_diff** — View changes between commits/working tree
- **git_log** — Commit history
- **git_commit** — Stage and commit files
- **git_branch** — List, create, switch, or delete branches
- **git_stash** — Stash/restore uncommitted changes

### Code Search & Analysis
- **grep** — Search file contents with regex, glob filtering, and context lines
- **find_files** — Find files by name pattern
- **find_definition** — Locate function/class/variable definitions across languages

### Project Intelligence
- **project_overview** — Auto-detect language, framework, deps, scripts, and structure
- **dependency_check** — Check for outdated npm dependencies
- **scaffold** — Generate boilerplate for components, modules, tests, API routes, and hooks

## Quick Start

```bash
# Install dependencies
npm install

# Build
npm run build

# Run the server
npm start
```

## Connecting to Claude Code

Add to your Claude Code MCP config (`~/.claude/claude_desktop_config.json` or project-level `.mcp.json`):

```json
{
  "mcpServers": {
    "local-dev-tools": {
      "command": "node",
      "args": ["/absolute/path/to/local_mcp_for_coding_tools/dist/index.js"]
    }
  }
}
```

## Connecting to Cursor

Add to your Cursor MCP settings:

```json
{
  "mcpServers": {
    "local-dev-tools": {
      "command": "node",
      "args": ["/absolute/path/to/local_mcp_for_coding_tools/dist/index.js"]
    }
  }
}
```

## Development

```bash
# Run in development mode (ts-node)
npm run dev

# Clean build artifacts
npm run clean
```

## Architecture

```
src/
├── index.ts                 # Server entry point
└── tools/
    ├── file-operations.ts   # File read/write/edit/list
    ├── code-execution.ts    # Shell command & script execution
    ├── git-operations.ts    # Git status/diff/log/commit/branch/stash
    ├── code-search.ts       # Grep, find files, find definitions
    └── project-info.ts      # Project overview, deps, scaffolding
```

## License

ISC
