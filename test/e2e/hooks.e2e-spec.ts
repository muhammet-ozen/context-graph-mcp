import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import {
  AnchorKind,
  EntryKind,
  LinkType,
  NodeType,
} from '../../src/graph/graph.enums.js';
import { LinkService } from '../../src/graph/services/link.service.js';
import { NodeService } from '../../src/graph/services/node.service.js';

describe('Claude Code hook routes (e2e)', () => {
  let app: INestApplication<App>;
  let repo: string;
  let subfolder: string;

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/hooks/${path}`).send(body).expect(200);
  const context = (response: { body: Record<string, any> }) =>
    response.body.hookSpecificOutput?.additionalContext as string | undefined;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    // A fake repository, so the project name comes from the folder holding .git.
    repo = join(mkdtempSync(join(tmpdir(), 'context-graph-hooks-')), 'shop');
    subfolder = join(repo, 'src', 'billing');
    mkdirSync(join(repo, '.git'), { recursive: true });
    mkdirSync(subfolder, { recursive: true });

    const nodes = app.get(NodeService);
    const invoice = await nodes.save({
      project: 'shop',
      type: NodeType.Component,
      title: 'Invoice service',
      summary: 'Creates invoices',
      anchors: [{ kind: AnchorKind.File, value: 'src/billing/invoice.ts' }],
      entries: [
        { kind: EntryKind.Instruction, content: 'Keep the number format' },
        { kind: EntryKind.Note, content: 'Finalization is idempotent' },
      ],
    });
    const decision = await nodes.save({
      project: 'shop',
      type: NodeType.Decision,
      title: 'Invoices are immutable',
      summary: 'Finalized invoices are never edited',
      entries: [
        { kind: EntryKind.Instruction, content: 'Never edit a finalized one' },
      ],
    });
    const refunds = await nodes.save({
      project: 'shop',
      type: NodeType.Component,
      title: 'Refund service',
      summary: 'Issues refunds',
    });
    const links = app.get(LinkService);
    await links.link({
      sourceId: invoice.node!.id,
      targetId: decision.node!.id,
      type: LinkType.DecidedBy,
    });
    await links.link({
      sourceId: refunds.node!.id,
      targetId: invoice.node!.id,
      type: LinkType.DependsOn,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('injects the project index and usage rules at session start', async () => {
    const response = await post('session-start', {
      session_id: 's1',
      cwd: subfolder,
      source: 'startup',
    });

    expect(response.body.hookSpecificOutput.hookEventName).toBe('SessionStart');
    const text = context(response)!;
    expect(text).toContain('[component] Invoice service — Creates invoices');
    expect(text).toContain('project name in context-graph is "shop"');
    expect(text).not.toContain('Unsaved knowledge');
  });

  it('asks for unsaved knowledge to be saved after compaction', async () => {
    const response = await post('session-start', {
      session_id: 's1',
      cwd: repo,
      source: 'compact',
    });
    expect(context(response)).toContain('Unsaved knowledge for context-graph');
  });

  it('injects instructions for an anchored file, once per session', async () => {
    const edit = {
      session_id: 's2',
      cwd: repo,
      tool_name: 'Edit',
      tool_input: { file_path: join(repo, 'src/billing/invoice.ts') },
    };
    const first = await post('pre-tool-use', edit);

    expect(first.body.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    const text = context(first)!;
    expect(text).toContain('knowledge attached to invoice.ts');
    expect(text).toContain('MUST: Keep the number format');
    expect(text).toContain('1 note(s)');
    expect(text).toContain('Relies on [decision] Invoices are immutable');
    expect(text).toContain('MUST: Never edit a finalized one');
    expect(text).toMatch(/May be affected by this change: Refund service/);

    expect((await post('pre-tool-use', edit)).body).toEqual({});
    expect(
      context(await post('pre-tool-use', { ...edit, session_id: 's3' })),
    ).toContain('MUST: Keep the number format');
  });

  it('explains the file again after the session restarts', async () => {
    const edit = {
      session_id: 's4',
      cwd: repo,
      tool_input: { file_path: join(repo, 'src/billing/invoice.ts') },
    };
    await post('pre-tool-use', edit);
    await post('session-start', {
      session_id: 's4',
      cwd: repo,
      source: 'compact',
    });

    expect(context(await post('pre-tool-use', edit))).toContain(
      'knowledge attached to invoice.ts',
    );
  });

  it('stays silent for files with no knowledge attached', async () => {
    const response = await post('pre-tool-use', {
      session_id: 's5',
      cwd: repo,
      tool_input: { file_path: join(repo, 'README.md') },
    });
    expect(response.body).toEqual({});
    expect((await post('pre-tool-use', {})).body).toEqual({});
  });
});
