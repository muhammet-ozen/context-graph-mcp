import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { GraphNode } from '../entities/graph-node.entity.js';
import { NodeAnchor } from '../entities/node-anchor.entity.js';
import { NodeEntry } from '../entities/node-entry.entity.js';
import {
  AnchorKind,
  EntryKind,
  EntryStatus,
  NodeStatus,
  NodeType,
} from '../graph.enums.js';

// undefined: every project. null: global nodes only. number: that project plus global nodes.
export type ProjectScope = number | null | undefined;

export interface NewNode {
  projectId: number | null;
  type: NodeType;
  title: string;
  summary: string;
  entries: { kind: EntryKind; content: string }[];
  anchors: { kind: AnchorKind; value: string }[];
}

export interface SearchHit {
  id: number;
  type: NodeType;
  title: string;
  summary: string;
  status: NodeStatus;
  projectId: number | null;
  snippet: string;
}

@Injectable()
export class GraphNodeRepository {
  constructor(
    @InjectRepository(GraphNode) private readonly nodes: Repository<GraphNode>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // Non-archived nodes with their active entries and anchors.
  async findVisible(scope?: ProjectScope): Promise<GraphNode[]> {
    const visible = { status: Not(NodeStatus.Archived) };
    const global = { ...visible, projectId: IsNull() };
    const nodes = await this.nodes.find({
      where:
        scope === undefined
          ? visible
          : scope === null
            ? global
            : [{ ...visible, projectId: scope }, global],
      relations: { entries: true, anchors: true, project: true },
      order: { id: 'ASC' },
    });
    return this.withActiveEntries(nodes);
  }

  async findOne(id: number): Promise<GraphNode | null> {
    const node = await this.nodes.findOne({
      where: { id },
      relations: { entries: true, anchors: true, project: true },
    });
    return node ? this.withActiveEntries([node])[0] : null;
  }

  async findByIds(ids: number[]): Promise<GraphNode[]> {
    const nodes = await this.nodes.find({
      where: { id: In(ids) },
      relations: { entries: true, anchors: true, project: true },
    });
    return this.withActiveEntries(nodes);
  }

  // Exact title within one scope: a project's own nodes, or the global ones.
  findByTitle(projectId: number | null, title: string) {
    return this.nodes.findOneBy({
      projectId: projectId ?? IsNull(),
      title,
    });
  }

  findTitlesInScope(projectId: number | null): Promise<GraphNode[]> {
    return this.nodes.find({
      select: { id: true, type: true, title: true, summary: true },
      where: {
        projectId: projectId ?? IsNull(),
        status: Not(NodeStatus.Archived),
      },
    });
  }

  // Node, entries and anchors in one transaction.
  create(values: NewNode): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const { entries, anchors, ...node } = values;
      const result = await manager.insert(GraphNode, node);
      const nodeId = result.identifiers[0].id as number;
      if (entries.length) {
        await manager.insert(
          NodeEntry,
          entries.map((entry) => ({ ...entry, nodeId })),
        );
      }
      if (anchors.length) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(NodeAnchor)
          .values(anchors.map((anchor) => ({ ...anchor, nodeId })))
          .orIgnore()
          .execute();
      }
      return nodeId;
    });
  }

  async update(
    id: number,
    changes: Partial<Pick<GraphNode, 'title' | 'summary' | 'type' | 'status'>>,
  ): Promise<boolean> {
    const result = await this.nodes.update({ id }, changes);
    return Boolean(result.affected);
  }

  // Full-text search over titles, summaries and active entries, best match per node.
  search(
    match: string,
    options: { scope?: ProjectScope; type?: NodeType; limit: number },
  ): Promise<SearchHit[]> {
    const filters: string[] = [`n.status <> '${NodeStatus.Archived}'`];
    const parameters: unknown[] = [match, match];
    if (options.scope === null) filters.push('n.project_id IS NULL');
    if (typeof options.scope === 'number') {
      filters.push('(n.project_id = ? OR n.project_id IS NULL)');
      parameters.push(options.scope);
    }
    if (options.type) {
      filters.push('n.type = ?');
      parameters.push(options.type);
    }
    parameters.push(options.limit);
    return this.dataSource.query<SearchHit[]>(
      `WITH hits AS (
         SELECT rowid AS node_id,
                bm25(nodes_fts, 10.0, 4.0) AS rank,
                snippet(nodes_fts, -1, '', '', '…', 12) AS snippet
           FROM nodes_fts WHERE nodes_fts MATCH ?
         UNION ALL
         SELECT e.node_id,
                bm25(node_entries_fts) AS rank,
                snippet(node_entries_fts, 0, '', '', '…', 16) AS snippet
           FROM node_entries_fts
           JOIN node_entries e ON e.id = node_entries_fts.rowid
          WHERE node_entries_fts MATCH ? AND e.status = '${EntryStatus.Active}'
       )
       SELECT n.id, n.type, n.title, n.summary, n.status,
              n.project_id AS projectId, MIN(h.rank) AS rank, h.snippet
         FROM hits h JOIN nodes n ON n.id = h.node_id
        WHERE ${filters.join(' AND ')}
        GROUP BY n.id ORDER BY rank LIMIT ?`,
      parameters,
    );
  }

  // Nodes anchored to a file; matches when either path is a trailing part of the other.
  async findIdsByFile(path: string, scope?: ProjectScope): Promise<number[]> {
    const filters = [`n.status <> '${NodeStatus.Archived}'`];
    const parameters: unknown[] = [AnchorKind.File, path, path, path, path];
    if (scope === null) filters.push('n.project_id IS NULL');
    if (typeof scope === 'number') {
      filters.push('(n.project_id = ? OR n.project_id IS NULL)');
      parameters.push(scope);
    }
    const rows = await this.dataSource.query<{ id: number }[]>(
      `SELECT DISTINCT n.id
         FROM node_anchors a JOIN nodes n ON n.id = a.node_id
        WHERE a.kind = ?
          AND (a.value = ?
               OR substr(?, -length(a.value) - 1) = '/' || a.value
               OR substr(a.value, -length(?) - 1) = '/' || ?)
          AND ${filters.join(' AND ')}
        ORDER BY n.id`,
      parameters,
    );
    return rows.map((row) => row.id);
  }

  private withActiveEntries(nodes: GraphNode[]): GraphNode[] {
    for (const node of nodes) {
      node.entries = node.entries
        .filter((entry) => entry.status === EntryStatus.Active)
        .sort((a, b) => a.id - b.id);
    }
    return nodes;
  }
}
