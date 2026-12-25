import { INestApplication } from '@nestjs/common';
import { connectMcpClient } from '@nestjs/mcp/testing';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';

describe('MCP tools (e2e)', () => {
  let app: INestApplication;
  let client: Awaited<ReturnType<typeof connectMcpClient>>;

  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    const [block] = result.content as { type: string; text: string }[];
    return { isError: result.isError === true, text: block.text };
  };
  const callJson = async (name: string, args: Record<string, unknown>) =>
    JSON.parse((await call(name, args)).text);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    client = await connectMcpClient(app);
  });

  afterAll(async () => {
    await client.close();
    await app.close();
  });

  it('advertises the nine tools, read ones marked read-only', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add_entry',
      'get_index',
      'get_node',
      'impact',
      'link_nodes',
      'save_node',
      'search',
      'update_entry',
      'update_node',
    ]);
    const readOnly = tools
      .filter((tool) => tool.annotations?.readOnlyHint)
      .map((tool) => tool.name)
      .sort();
    expect(readOnly).toEqual(['get_index', 'get_node', 'impact', 'search']);
    expect(tools.every((tool) => tool.description)).toBe(true);
  });

  it('saves, links and reads back knowledge through the tools', async () => {
    const service = await callJson('save_node', {
      project: 'mcp-e2e',
      type: 'component',
      title: 'Checkout service',
      summary: 'Takes payment and places orders',
      anchors: [{ kind: 'file', value: 'src/checkout.service.ts' }],
    });
    const decision = await callJson('save_node', {
      project: 'mcp-e2e',
      type: 'decision',
      title: 'Payments are idempotent',
      summary: 'Every charge carries an idempotency key',
      entries: [
        {
          kind: 'instruction',
          content: 'Never retry a charge without its key',
        },
      ],
    });
    expect(service.created && decision.created).toBe(true);

    const added = await callJson('add_entry', {
      nodeId: service.node.id,
      kind: 'note',
      content: 'Retries are driven by the queue',
    });
    expect(added.node.notes).toHaveLength(1);

    const linked = await callJson('link_nodes', {
      sourceId: service.node.id,
      targetId: decision.node.id,
      type: 'decided_by',
    });
    expect(linked.linked).toBe(
      'Checkout service is decided by Payments are idempotent',
    );

    const impact = await callJson('impact', {
      file: 'src/checkout.service.ts',
      project: 'mcp-e2e',
    });
    expect(impact.start[0].title).toBe('Checkout service');
    expect(impact.dependencies).toEqual([
      expect.objectContaining({
        title: 'Payments are idempotent',
        instructions: ['Never retry a charge without its key'],
      }),
    ]);

    const index = await call('get_index', { project: 'mcp-e2e' });
    expect(index.text).toContain('[decision] Payments are idempotent');
    expect(await callJson('search', { query: 'queue' })).toEqual([
      expect.objectContaining({ title: 'Checkout service' }),
    ]);
  });

  it('reports failures as tool errors the model can read', async () => {
    const missing = await call('get_node', { id: 999999 });
    expect(missing).toEqual({ isError: true, text: 'Node #999999 not found' });

    const invalid = await call('save_node', { type: 'nonsense', title: 'x' });
    expect(invalid.isError).toBe(true);
  });
});
