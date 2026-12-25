import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GraphNode } from '../entities/graph-node.entity.js';
import { LinkType, NodeType } from '../graph.enums.js';
import { GraphNodeRepository } from '../repositories/graph-node.repository.js';
import { LinkRepository, WalkStep } from '../repositories/link.repository.js';
import { NodeViewFactory } from './node-view.factory.js';
import { ProjectService } from './project.service.js';

export interface ImpactInput {
  nodeId?: number;
  file?: string;
  project?: string;
  hops?: number;
  direction?: 'affected' | 'dependencies' | 'both';
  linkTypes?: LinkType[];
}

@Injectable()
export class GraphQueryService {
  constructor(
    private readonly projects: ProjectService,
    private readonly nodes: GraphNodeRepository,
    private readonly links: LinkRepository,
    private readonly views: NodeViewFactory,
  ) {}

  // One line per node, short enough to inject at the start of a session.
  async index(project?: string): Promise<string> {
    const nodes = await this.nodes.findVisible(
      await this.projects.scope(project),
    );
    const scope = project
      ? `project "${project}" and global nodes`
      : 'all projects';
    if (!nodes.length) return `Context graph (${scope}): no nodes saved yet.`;
    const lines = nodes.map((node) => {
      const count = this.views.instructions(node).length;
      const suffix = count
        ? ` (${count} instruction${count === 1 ? '' : 's'})`
        : '';
      return `#${node.id} [${node.type}] ${node.title} — ${node.summary}${suffix}`;
    });
    return [
      `Context graph (${scope}): ${nodes.length} nodes. Use get_node for details and impact before editing.`,
      ...lines,
    ].join('\n');
  }

  async search(
    query: string,
    options: { project?: string; type?: NodeType; limit?: number } = {},
  ) {
    const words = query.match(/[\p{L}\p{N}_]+/gu) ?? [];
    if (!words.length) {
      throw new BadRequestException('The query has no searchable words');
    }
    // Quoted prefix terms joined with OR: nodes matching more words rank higher.
    const match = words.map((word) => `"${word}"*`).join(' OR ');
    const hits = await this.nodes.search(match, {
      scope: await this.projects.scope(options.project),
      type: options.type,
      limit: options.limit ?? 10,
    });
    const names = await this.projects.names();
    return hits.map(
      ({ projectId, id, type, title, summary, status, snippet }) => ({
        id,
        type,
        title,
        summary,
        status,
        project: projectId === null ? null : (names.get(projectId) ?? null),
        match: snippet,
      }),
    );
  }

  async impact(input: ImpactInput) {
    if ((input.nodeId === undefined) === (input.file === undefined)) {
      throw new BadRequestException('Give exactly one of nodeId or file');
    }
    const startIds = await this.startIds(input);
    if (!startIds.length) {
      return {
        start: [],
        affected: [],
        dependencies: [],
        message: `No nodes are anchored to ${input.file}. Use search to look for related nodes.`,
      };
    }

    const hops = input.hops ?? 2;
    const direction = input.direction ?? 'both';
    const types = input.linkTypes ?? [
      LinkType.DependsOn,
      LinkType.DecidedBy,
      LinkType.RelatedTo,
    ];
    // Two separate one-way walks, so "both" never zigzags through unrelated nodes.
    const affected =
      direction === 'dependencies'
        ? []
        : await this.links.walk(startIds, hops, 'dependents', types);
    const dependencies =
      direction === 'affected'
        ? []
        : await this.links.walk(startIds, hops, 'dependencies', types);

    const ids = [...affected, ...dependencies].flatMap((step) => step.path);
    const nodes = new Map(
      (await this.nodes.findByIds([...new Set([...startIds, ...ids])])).map(
        (node) => [node.id, node],
      ),
    );
    const start = [];
    for (const id of startIds) {
      const node = nodes.get(id);
      if (!node) continue;
      start.push(this.views.detail(node, await this.links.findForNode(id)));
    }
    return {
      start,
      affected: this.describe(affected, nodes),
      dependencies: this.describe(dependencies, nodes),
    };
  }

  private async startIds(input: ImpactInput): Promise<number[]> {
    if (input.file !== undefined) {
      return this.nodes.findIdsByFile(
        input.file,
        await this.projects.scope(input.project),
      );
    }
    const id = input.nodeId as number;
    if (!(await this.nodes.findOne(id))) {
      throw new NotFoundException(`Node #${id} not found`);
    }
    return [id];
  }

  private describe(steps: WalkStep[], nodes: Map<number, GraphNode>) {
    return steps.flatMap((step) => {
      const node = nodes.get(step.nodeId);
      if (!node) return [];
      return [
        {
          ...this.views.summary(node),
          hops: step.depth,
          path: step.path
            .map((id) => nodes.get(id)?.title ?? `#${id}`)
            .join(' → '),
          instructions: this.views.instructions(node),
        },
      ];
    });
  }
}
