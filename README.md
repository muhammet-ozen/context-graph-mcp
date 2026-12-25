# context-graph-mcp

A local MCP server that gives Claude Code a long-lived memory for your projects. Knowledge is stored as a graph of linked nodes in SQLite, so it survives context compaction and carries over between sessions.

It is meant for the things you cannot recover by reading the code: decisions and their reasons, constraints, business rules, and "if you touch X, also check Y".

## How it works

- **Nodes** are the things worth remembering: a component, decision, constraint, rule or topic. Each has a title and a one-line summary, and belongs to a project or is global.
- **Entries** are the content of a node. An entry is either a **note** (background) or an **instruction** (something Claude must follow when it touches that node).
- **Links** connect nodes with a type: `depends_on`, `decided_by`, `supersedes` or `related_to`. They are what make impact analysis possible.
- **Anchors** tie a node to something concrete: a file, repo, URL or symbol. A node can have several.

Three Claude Code hooks make the graph get used without relying on Claude remembering to ask:

| When | What happens |
|---|---|
| A session starts, resumes or is compacted | The index of nodes for the current repository is put into context, with the rules for when to save |
| Before every `Edit` or `Write` | If the file has nodes anchored to it, their instructions, what they rely on and what may be affected are shown to Claude first |
| Before compaction | The summary is told to keep unsaved decisions under a fixed heading, which the next session start asks Claude to save |

## Requirements

- Node.js 22.22 or later, with npm 11 (npm 10 can fail to resolve the dependencies; the setup script falls back to npm 11 by itself)
- [Claude Code](https://claude.com/claude-code)
- `jq` and `curl`

## Setup

```bash
git clone https://github.com/muhammet-ozen/context-graph-mcp.git
cd context-graph-mcp
scripts/claude-setup.sh install
```

`install` builds the server and then, for your user only:

- adds the three hooks and permission for the four read-only tools to `~/.claude/settings.json` (a backup is kept beside it as `settings.json.context-graph.bak`)
- registers the server with Claude Code for all your projects

It is safe to run more than once. `scripts/claude-setup.sh status` shows what is set up, and `scripts/claude-setup.sh uninstall` removes everything it added without touching your saved graph.

## Running

Start the server before opening a Claude session:

```bash
npm run start:prod
```

Then open Claude Code in any repository and run `/mcp`: `context-graph` should be listed as connected. If the server is not running, the hooks stay silent and the tools are unavailable; nothing else breaks.

The project name Claude uses is the name of the folder that holds `.git`, so every repository gets its own set of nodes plus the global ones.

Saving is prompted: the five tools that write to the graph ask for approval, so you see everything Claude stores. You can also just tell it to "save this".

## Tools

| Tool | Purpose |
|---|---|
| `get_index` | One line per node for a project: id, type, title, summary, instruction count |
| `search` | Full-text search over titles, summaries, notes and instructions |
| `get_node` | One node in full: instructions, notes, anchors and direct links |
| `impact` | From a file or a node, the nodes that may be affected and the nodes it relies on, up to 4 links away |
| `save_node` | Create a node; returns existing matches instead when a similar title exists |
| `update_node` | Change a node's fields, status or anchors; archiving replaces deletion |
| `add_entry` | Add a note or instruction to a node |
| `update_entry` | Rewrite, archive or mark an entry as verified |
| `link_nodes` | Create or remove a typed link between two nodes |

## Viewing the graph

With the server running, open <http://127.0.0.1:5555/graph> for an interactive diagram: search, filter by node type, and click a node to read its instructions, notes and links. Add `?project=<name>` to limit it to one project.

<http://127.0.0.1:5555/graph/export> downloads the same page as a single self-contained HTML file that works offline.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `5555` | Port the server listens on. Pass the same value to `claude-setup.sh install`. |
| `CONTEXT_GRAPH_DB` | `data/graph.db` in this folder | Path of the SQLite database |

The server listens on `127.0.0.1` only and has no authentication, so it is reachable from your own machine and nowhere else. The database is a local file: each person who sets this up has their own graph.

## Development

```bash
npm run start:dev   # run with reload
npm test            # unit tests, on an in-memory database
npm run test:e2e    # end-to-end tests, each file on its own temporary database
npm run lint
```

Built with NestJS, TypeORM and SQLite (`better-sqlite3`, with FTS5 for search) and `@nestjs/mcp`. The schema is created by a migration at startup.

```
src/
├── database/          connection config and migrations
└── graph/
    ├── controllers/   /graph page and the /hooks routes
    ├── entities/      projects, nodes, entries, anchors, links
    ├── repositories/  all database queries, one class per entity
    ├── services/      node, link, query, export and hook logic
    ├── templates/     the graph page
    └── tools/         the MCP tools and their input schemas
test/
├── unit/
└── e2e/
```
