import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Link } from '../entities/link.entity.js';
import { LinkType, NodeStatus } from '../graph.enums.js';

export interface WalkStep {
  nodeId: number;
  depth: number;
  path: number[];
}

@Injectable()
export class LinkRepository {
  constructor(
    @InjectRepository(Link) private readonly links: Repository<Link>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // Links whose two ends are both in the given set of nodes.
  async findAmong(nodeIds: Iterable<number>): Promise<Link[]> {
    const ids = new Set(nodeIds);
    const links = await this.links.find({ order: { id: 'ASC' } });
    return links.filter(
      (link) => ids.has(link.sourceId) && ids.has(link.targetId),
    );
  }

  // Links touching the node, in either direction, with both ends loaded.
  findForNode(nodeId: number): Promise<Link[]> {
    return this.links.find({
      where: [{ sourceId: nodeId }, { targetId: nodeId }],
      relations: { source: true, target: true },
      order: { id: 'ASC' },
    });
  }

  // Creates the link, or updates the note of one that already exists.
  async save(
    sourceId: number,
    targetId: number,
    type: LinkType,
    note: string | null,
  ): Promise<void> {
    await this.links.upsert({ sourceId, targetId, type, note }, [
      'sourceId',
      'targetId',
      'type',
    ]);
  }

  async remove(
    sourceId: number,
    targetId: number,
    type: LinkType,
  ): Promise<boolean> {
    const result = await this.links.delete({ sourceId, targetId, type });
    return Boolean(result.affected);
  }

  // Walks out from the start nodes up to `hops` links, returning the shortest route to each node reached.
  // "dependents" follows links backwards (who relies on the start); "dependencies" follows them forwards.
  // related_to has no direction and is followed both ways.
  async walk(
    startIds: number[],
    hops: number,
    direction: 'dependents' | 'dependencies',
    types: LinkType[],
  ): Promise<WalkStep[]> {
    if (!startIds.length || !types.length) return [];
    const near = direction === 'dependents' ? 'target_id' : 'source_id';
    const far = direction === 'dependents' ? 'source_id' : 'target_id';
    const rows = await this.dataSource.query<
      { nodeId: number; depth: number; path: string }[]
    >(
      `WITH RECURSIVE walk(node_id, depth, path) AS (
         SELECT id, 0, ',' || id || ',' FROM nodes
          WHERE id IN (${startIds.map(() => '?').join(', ')})
         UNION ALL
         SELECT next.id, walk.depth + 1, walk.path || next.id || ','
           FROM walk
           JOIN links l
             ON l.type IN (${types.map(() => '?').join(', ')})
            AND (l.${near} = walk.node_id
                 OR (l.type = '${LinkType.RelatedTo}' AND l.${far} = walk.node_id))
           JOIN nodes next
             ON next.id = CASE WHEN l.${near} = walk.node_id THEN l.${far} ELSE l.${near} END
            AND next.status <> '${NodeStatus.Archived}'
          WHERE walk.depth < ?
            AND instr(walk.path, ',' || next.id || ',') = 0
       )
       SELECT node_id AS nodeId, MIN(depth) AS depth, path
         FROM walk WHERE depth > 0
        GROUP BY node_id ORDER BY depth, node_id`,
      [...startIds, ...types, hops],
    );
    const starts = new Set(startIds);
    return rows
      .filter((row) => !starts.has(row.nodeId))
      .map((row) => ({
        nodeId: row.nodeId,
        depth: row.depth,
        path: row.path.split(',').filter(Boolean).map(Number),
      }));
  }
}
