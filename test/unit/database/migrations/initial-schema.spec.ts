import { DataSource } from 'typeorm';
import { GraphNode } from '../../../../src/graph/entities/graph-node.entity.js';
import { Link } from '../../../../src/graph/entities/link.entity.js';
import { NodeAnchor } from '../../../../src/graph/entities/node-anchor.entity.js';
import { NodeEntry } from '../../../../src/graph/entities/node-entry.entity.js';
import { Project } from '../../../../src/graph/entities/project.entity.js';
import {
  AnchorKind,
  EntryKind,
  LinkType,
  NodeType,
} from '../../../../src/graph/graph.enums.js';
import { InitialSchema1766620800000 } from '../../../../src/database/migrations/1766620800000-initial-schema.js';

describe('InitialSchema migration', () => {
  let dataSource: DataSource;

  beforeEach(async () => {
    dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: [Project, GraphNode, NodeEntry, NodeAnchor, Link],
      migrations: [InitialSchema1766620800000],
      migrationsRun: true,
    });
    await dataSource.initialize();
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  const createNode = (title: string, projectId: number | null = null) =>
    dataSource.getRepository(GraphNode).save({
      projectId,
      type: NodeType.Component,
      title,
      summary: `${title} summary`,
    });

  const search = (table: string, term: string) =>
    dataSource.query<{ rowid: number }[]>(
      `SELECT rowid FROM "${table}" WHERE "${table}" MATCH ?`,
      [term],
    );

  it('creates exactly the schema the entities describe', async () => {
    const pending = await dataSource.driver.createSchemaBuilder().log();
    expect(pending.upQueries.map((query) => query.query)).toEqual([]);
  });

  it('stores a node with entries, anchors and a link', async () => {
    const project = await dataSource
      .getRepository(Project)
      .save({ name: 'demo' });
    const api = await createNode('API', project.id);
    const db = await createNode('Database', project.id);
    await dataSource.getRepository(NodeEntry).save([
      { nodeId: api.id, kind: EntryKind.Note, content: 'Uses REST' },
      {
        nodeId: api.id,
        kind: EntryKind.Instruction,
        content: 'Never break v1 routes',
      },
    ]);
    await dataSource
      .getRepository(NodeAnchor)
      .save({ nodeId: api.id, kind: AnchorKind.File, value: 'src/api.ts' });
    await dataSource
      .getRepository(Link)
      .save({ sourceId: api.id, targetId: db.id, type: LinkType.DependsOn });

    const loaded = await dataSource.getRepository(GraphNode).findOneOrFail({
      where: { id: api.id },
      relations: { project: true, entries: true, anchors: true },
    });
    expect(loaded.project?.name).toBe('demo');
    expect(loaded.status).toBe('active');
    expect(loaded.entries).toHaveLength(2);
    expect(loaded.anchors).toHaveLength(1);
    expect(await dataSource.getRepository(Link).count()).toBe(1);
  });

  it('keeps titles unique per project and among global nodes', async () => {
    const [first, second] = await dataSource
      .getRepository(Project)
      .save([{ name: 'first' }, { name: 'second' }]);
    await createNode('Auth', first.id);
    await createNode('Auth', second.id);
    await createNode('Auth');

    await expect(createNode('Auth', first.id)).rejects.toThrow(/UNIQUE/);
    await expect(createNode('Auth')).rejects.toThrow(/UNIQUE/);
  });

  it('rejects self links and duplicate links', async () => {
    const a = await createNode('A');
    const b = await createNode('B');
    const links = dataSource.getRepository(Link);
    await links.insert({
      sourceId: a.id,
      targetId: b.id,
      type: LinkType.DependsOn,
    });

    await expect(
      links.insert({
        sourceId: a.id,
        targetId: a.id,
        type: LinkType.RelatedTo,
      }),
    ).rejects.toThrow(/CHECK/);
    await expect(
      links.insert({
        sourceId: a.id,
        targetId: b.id,
        type: LinkType.DependsOn,
      }),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('refuses to delete a project that still has nodes', async () => {
    const project = await dataSource
      .getRepository(Project)
      .save({ name: 'demo' });
    await createNode('API', project.id);

    await expect(
      dataSource.getRepository(Project).delete({ id: project.id }),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('keeps full-text search in sync with nodes and entries', async () => {
    const node = await createNode('Billing');
    const entry = await dataSource.getRepository(NodeEntry).save({
      nodeId: node.id,
      kind: EntryKind.Note,
      content: 'Invoices are immutable',
    });

    expect(await search('nodes_fts', 'billing')).toEqual([{ rowid: node.id }]);
    expect(await search('node_entries_fts', 'invoices')).toEqual([
      { rowid: entry.id },
    ]);

    await dataSource
      .getRepository(NodeEntry)
      .update({ id: entry.id }, { content: 'Refunds need approval' });
    expect(await search('node_entries_fts', 'invoices')).toEqual([]);
    expect(await search('node_entries_fts', 'refunds')).toEqual([
      { rowid: entry.id },
    ]);
  });

  it('cascades a node delete to its rows and search index', async () => {
    const node = await createNode('Billing');
    const other = await createNode('Ledger');
    await dataSource.getRepository(NodeEntry).save({
      nodeId: node.id,
      kind: EntryKind.Note,
      content: 'Invoices are immutable',
    });
    await dataSource
      .getRepository(NodeAnchor)
      .save({ nodeId: node.id, kind: AnchorKind.Repo, value: 'billing' });
    await dataSource.getRepository(Link).save({
      sourceId: other.id,
      targetId: node.id,
      type: LinkType.DependsOn,
    });

    await dataSource.getRepository(GraphNode).delete({ id: node.id });

    expect(await dataSource.getRepository(NodeEntry).count()).toBe(0);
    expect(await dataSource.getRepository(NodeAnchor).count()).toBe(0);
    expect(await dataSource.getRepository(Link).count()).toBe(0);
    expect(await search('nodes_fts', 'billing')).toEqual([]);
    expect(await search('node_entries_fts', 'invoices')).toEqual([]);
  });

  it('reverts cleanly', async () => {
    await dataSource.undoLastMigration();
    const tables = await dataSource.query<{ name: string }[]>(
      `SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> 'migrations'`,
    );
    expect(tables).toEqual([]);
  });
});
