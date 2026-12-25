import { Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { GraphQueryService } from './graph-query.service.js';

export interface HookSessionInput {
  cwd?: string;
  sessionId?: string;
  source?: string;
}

export interface HookEditInput {
  cwd?: string;
  sessionId?: string;
  file?: string;
}

// Builds the text that Claude Code hooks inject into a session.
@Injectable()
export class HookContextService {
  // Files already explained in each session, so an edit loop is not told the same thing twice.
  private readonly explained = new Map<string, Set<string>>();

  constructor(private readonly queries: GraphQueryService) {}

  async sessionStart(input: HookSessionInput): Promise<string> {
    // Any start, including after compaction, begins with an empty context.
    if (input.sessionId) this.explained.delete(input.sessionId);
    const project = this.projectName(input.cwd);
    const lines = [await this.queries.index(project)];
    if (project) {
      lines.push(
        `This repository's project name in context-graph is "${project}": pass it as "project" to the context-graph tools.`,
      );
    }
    lines.push(
      'Knowledge attached to a file is shown automatically before you edit it; call impact yourself before larger changes or when changing a decision.',
      'When the user states a decision, constraint or rule that the code does not record, save it straight away: add_entry for another fact about an existing node, save_node for a new thing, link_nodes for what depends on what.',
    );
    if (input.source === 'compact') {
      lines.push(
        'Context was just compacted. If the summary has a section titled "Unsaved knowledge for context-graph", save each item in it now.',
      );
    }
    return lines.join('\n');
  }

  // Null when there is nothing new to say about the file.
  async beforeEdit(input: HookEditInput): Promise<string | null> {
    if (!input.file) return null;
    const seen = this.seenFiles(input.sessionId);
    if (seen?.has(input.file)) return null;

    const impact = await this.queries.impact({
      file: input.file,
      project: this.projectName(input.cwd),
      hops: 1,
    });
    if (!impact.start.length) return null;
    seen?.add(input.file);

    const lines = [
      `context-graph knowledge attached to ${basename(input.file)}:`,
    ];
    for (const node of impact.start) {
      lines.push(
        `• [${node.type}] ${node.title} (#${node.id}) — ${node.summary}`,
      );
      for (const instruction of node.instructions) {
        lines.push(`  - MUST: ${instruction.content}`);
      }
      if (node.notes.length) {
        lines.push(`  - ${node.notes.length} note(s): get_node ${node.id}`);
      }
    }
    for (const node of impact.dependencies) {
      lines.push(`Relies on [${node.type}] ${node.title} (#${node.id})`);
      for (const instruction of node.instructions) {
        lines.push(`  - MUST: ${instruction}`);
      }
    }
    if (impact.affected.length) {
      const names = impact.affected
        .map((node) => `${node.title} (#${node.id})`)
        .join(', ');
      lines.push(`May be affected by this change: ${names}`);
    }
    return lines.join('\n');
  }

  // The folder holding .git above cwd, else cwd itself.
  private projectName(cwd?: string): string | undefined {
    if (!cwd) return undefined;
    for (let dir = cwd; ; dir = dirname(dir)) {
      if (existsSync(join(dir, '.git'))) return basename(dir);
      if (dirname(dir) === dir) return basename(cwd);
    }
  }

  private seenFiles(sessionId?: string): Set<string> | undefined {
    if (!sessionId) return undefined;
    let seen = this.explained.get(sessionId);
    if (!seen) {
      // Forget the oldest session once many have accumulated.
      if (this.explained.size >= 200) {
        this.explained.delete(this.explained.keys().next().value as string);
      }
      seen = new Set();
      this.explained.set(sessionId, seen);
    }
    return seen;
  }
}
