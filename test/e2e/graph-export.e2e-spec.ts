import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { GraphNode } from '../../src/graph/entities/graph-node.entity.js';
import { Link } from '../../src/graph/entities/link.entity.js';
import { NodeEntry } from '../../src/graph/entities/node-entry.entity.js';
import { Project } from '../../src/graph/entities/project.entity.js';
import {
  EntryKind,
  EntryStatus,
  LinkType,
  NodeStatus,
  NodeType,
} from '../../src/graph/graph.enums.js';

describe('Graph export (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  const graphData = (html: string) => {
    const match = /<script id="graph-data"[^>]*>(.*?)<\/script>/s.exec(html);
    return JSON.parse(match![1]) as {
      project: string | null;
      nodes: { title: string; entries: { content: string }[] }[];
      links: { type: string }[];
    };
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);

    const [billing, other] = await dataSource
      .getRepository(Project)
      .save([{ name: 'billing' }, { name: 'other' }]);
    const node = (title: string, projectId: number | null, extra = {}) =>
      dataSource.getRepository(GraphNode).save({
        projectId,
        type: NodeType.Component,
        title,
        summary: `${title} summary`,
        ...extra,
      });
    const invoices = await node('Invoices', billing.id);
    const ledger = await node('Ledger', billing.id);
    await node('Naming rules', null);
    await node('Elsewhere', other.id);
    await node('Old thing', billing.id, { status: NodeStatus.Archived });
    await dataSource.getRepository(NodeEntry).save([
      {
        nodeId: invoices.id,
        kind: EntryKind.Instruction,
        content: 'Never edit </script><b>finalized</b> invoices',
      },
      {
        nodeId: invoices.id,
        kind: EntryKind.Note,
        content: 'Retired note',
        status: EntryStatus.Archived,
      },
    ]);
    await dataSource.getRepository(Link).save({
      sourceId: invoices.id,
      targetId: ledger.id,
      type: LinkType.DependsOn,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the whole graph as an HTML page', async () => {
    const response = await request(app.getHttpServer())
      .get('/graph')
      .expect(200)
      .expect('Content-Type', /text\/html/);

    const data = graphData(response.text);
    expect(data.nodes.map((node) => node.title)).toEqual([
      'Invoices',
      'Ledger',
      'Naming rules',
      'Elsewhere',
    ]);
    expect(response.text).toContain('<a id="export"');
    expect(data.links).toEqual([
      expect.objectContaining({ type: 'depends_on' }),
    ]);
    expect(data.nodes[0].entries.map((entry) => entry.content)).toEqual([
      'Never edit </script><b>finalized</b> invoices',
    ]);
  });

  it('limits a project export to that project plus global nodes', async () => {
    const response = await request(app.getHttpServer())
      .get('/graph?project=billing')
      .expect(200);

    const data = graphData(response.text);
    expect(data.project).toBe('billing');
    expect(data.nodes.map((node) => node.title)).toEqual([
      'Invoices',
      'Ledger',
      'Naming rules',
    ]);
  });

  it('offers the page as a download', async () => {
    const response = await request(app.getHttpServer())
      .get('/graph/export?project=billing')
      .expect(200);

    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="context-graph-billing-\d{4}-\d{2}-\d{2}\.html"$/,
    );
  });

  it('answers 404 for an unknown project', async () => {
    await request(app.getHttpServer()).get('/graph?project=nope').expect(404);
  });
});
