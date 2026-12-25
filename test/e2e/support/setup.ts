import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Runs once per test file: each gets its own database, away from the real data/graph.db.
process.env.CONTEXT_GRAPH_DB = join(
  mkdtempSync(join(tmpdir(), 'context-graph-e2e-')),
  'graph.db',
);
