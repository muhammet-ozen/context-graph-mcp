import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import {
  AnchorKind,
  EntryKind,
  LinkType,
  NodeStatus,
  NodeType,
} from '../../../../src/graph/graph.enums.js';
import { GraphQueryService } from '../../../../src/graph/services/graph-query.service.js';
import { LinkService } from '../../../../src/graph/services/link.service.js';
import { NodeService } from '../../../../src/graph/services/node.service.js';
import { GraphTesting } from '../../support/graph-testing.js';

describe('GraphQueryService', () => {
  let moduleRef: TestingModule;
  let queries: GraphQueryService;
  let nodes: NodeService;
  let links: LinkService;
  const ids: Record<string, number> = {};

  const titles = (items: { title: string }[]) =>
    items.map((item) => item.title).sort();

  beforeEach(async () => {
    moduleRef = await GraphTesting.createModule();
    queries = moduleRef.get(GraphQueryService);
    nodes = moduleRef.get(NodeService);
    links = moduleRef.get(LinkService);

    const add = async (
      key: string,
      title: string,
      type = NodeType.Component,
      extra = {},
    ) => {
      const result = await nodes.save({
        project: 'billing',
        type,
        title,
        summary: `${title} summary`,
        force: true,
        ...extra,
      });
      ids[key] = result.node!.id;
    };
    await add('invoice', 'Invoice service', NodeType.Component, {
      anchors: [
        { kind: AnchorKind.File, value: 'src/billing/invoice.service.ts' },
      ],
      entries: [
        { kind: EntryKind.Instruction, content: 'Keep the number format' },
        { kind: EntryKind.Note, content: 'Finalization is idempotent' },
      ],
    });
    await add('ledger', 'Ledger');
    await add('immutable', 'Invoices are immutable', NodeType.Decision, {
      entries: [
        { kind: EntryKind.Instruction, content: 'Never edit a finalized one' },
      ],
    });
    await add('refund', 'Refund service');
    await add('pdf', 'PDF renderer');
    await add('refundUi', 'Refund screen');
    await add('naming', 'Naming conventions', NodeType.Topic, {
      project: undefined,
    });
    await nodes.save({
      project: 'other',
      type: NodeType.Component,
      title: 'Invoice importer',
      summary: 'Imports invoices from elsewhere',
    });

    const link = (source: string, target: string, type = LinkType.DependsOn) =>
      links.link({ sourceId: ids[source], targetId: ids[target], type });
    await link('invoice', 'ledger');
    await link('invoice', 'immutable', LinkType.DecidedBy);
    await link('refund', 'invoice');
    await link('pdf', 'invoice');
    await link('refundUi', 'refund');
    await link('invoice', 'naming', LinkType.RelatedTo);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  describe('impact', () => {
    it('separates what may break from what the start relies on', async () => {
      const result = await queries.impact({ nodeId: ids.invoice });

      expect(titles(result.start)).toEqual(['Invoice service']);
      expect(result.start[0].instructions).toHaveLength(1);
      expect(titles(result.affected)).toEqual([
        'Naming conventions',
        'PDF renderer',
        'Refund screen',
        'Refund service',
      ]);
      expect(titles(result.dependencies)).toEqual([
        'Invoices are immutable',
        'Ledger',
        'Naming conventions',
      ]);
    });

    it('reports hops, the path and instructions for each node', async () => {
      const result = await queries.impact({ nodeId: ids.invoice });

      expect(
        result.affected.find((node) => node.title === 'Refund screen'),
      ).toMatchObject({
        hops: 2,
        path: 'Invoice service → Refund service → Refund screen',
      });
      expect(
        result.dependencies.find(
          (node) => node.title === 'Invoices are immutable',
        ),
      ).toMatchObject({
        hops: 1,
        instructions: ['Never edit a finalized one'],
      });
    });

    it('honours hops, direction and link types', async () => {
      const oneHop = await queries.impact({ nodeId: ids.invoice, hops: 1 });
      expect(titles(oneHop.affected)).not.toContain('Refund screen');

      const affectedOnly = await queries.impact({
        nodeId: ids.invoice,
        direction: 'affected',
      });
      expect(affectedOnly.dependencies).toEqual([]);

      const dependsOnly = await queries.impact({
        nodeId: ids.invoice,
        linkTypes: [LinkType.DependsOn],
      });
      expect(titles(dependsOnly.dependencies)).toEqual(['Ledger']);
    });

    it('starts from the nodes anchored to a file, relative or absolute', async () => {
      for (const file of [
        'src/billing/invoice.service.ts',
        '/Users/me/repo/src/billing/invoice.service.ts',
      ]) {
        const result = await queries.impact({ file, project: 'billing' });
        expect(titles(result.start)).toEqual(['Invoice service']);
        expect(titles(result.affected)).toContain('Refund service');
      }

      const none = await queries.impact({ file: 'src/unknown.ts' });
      expect(none.start).toEqual([]);
      expect(none.message).toContain('src/unknown.ts');
    });

    it('skips archived nodes and survives a cycle', async () => {
      await nodes.update(ids.pdf, { status: NodeStatus.Archived });
      await links.link({
        sourceId: ids.ledger,
        targetId: ids.refund,
        type: LinkType.DependsOn,
      });

      const result = await queries.impact({ nodeId: ids.invoice, hops: 4 });
      expect(titles(result.affected)).not.toContain('PDF renderer');
      expect(titles(result.affected)).toContain('Ledger');
      expect(titles(result.affected)).not.toContain('Invoice service');
    });

    it('rejects a call without exactly one starting point', async () => {
      await expect(queries.impact({})).rejects.toThrow(BadRequestException);
      await expect(queries.impact({ nodeId: 1, file: 'a.ts' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(queries.impact({ nodeId: 999 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('search', () => {
    it('matches titles and entry text, with the matching snippet', async () => {
      const byTitle = await queries.search('ledger', { project: 'billing' });
      expect(byTitle[0]).toMatchObject({ title: 'Ledger', project: 'billing' });

      const byEntry = await queries.search('idempotent');
      expect(byEntry).toEqual([
        expect.objectContaining({
          title: 'Invoice service',
          match: expect.stringContaining('idempotent'),
        }),
      ]);
    });

    it('scopes by project and filters by type', async () => {
      expect(titles(await queries.search('invoice'))).toContain(
        'Invoice importer',
      );
      expect(
        titles(await queries.search('invoice', { project: 'billing' })),
      ).not.toContain('Invoice importer');
      expect(
        titles(
          await queries.search('invoice', {
            project: 'billing',
            type: NodeType.Decision,
          }),
        ),
      ).toEqual(['Invoices are immutable']);
    });

    it('copes with punctuation and rejects an empty query', async () => {
      await expect(
        queries.search('"double-entry" (ledger) AND -'),
      ).resolves.toEqual([expect.objectContaining({ title: 'Ledger' })]);
      await expect(queries.search('"" --- ()')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('index', () => {
    it('lists one line per node with its instruction count', async () => {
      const index = await queries.index('billing');

      expect(index).toContain(
        `#${ids.invoice} [component] Invoice service — Invoice service summary (1 instruction)`,
      );
      expect(index).toContain('Naming conventions');
      expect(index).not.toContain('Invoice importer');
    });

    it('shows only global nodes for a project with none of its own', async () => {
      const index = await queries.index('brand-new');
      expect(index).toContain('Naming conventions');
      expect(index).not.toContain('Invoice service');
    });
  });
});
