import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseErrors } from '../../database/database-errors.js';
import { GraphNode } from '../entities/graph-node.entity.js';
import {
  EntryKind,
  EntryStatus,
  NodeStatus,
  NodeType,
} from '../graph.enums.js';
import { GraphNodeRepository } from '../repositories/graph-node.repository.js';
import { LinkRepository } from '../repositories/link.repository.js';
import {
  AnchorValue,
  NodeAnchorRepository,
} from '../repositories/node-anchor.repository.js';
import { NodeEntryRepository } from '../repositories/node-entry.repository.js';
import { ProjectRepository } from '../repositories/project.repository.js';
import { NodeViewFactory } from './node-view.factory.js';

export interface SaveNodeInput {
  project?: string;
  type: NodeType;
  title: string;
  summary: string;
  entries?: { kind: EntryKind; content: string }[];
  anchors?: AnchorValue[];
  force?: boolean;
}

export interface UpdateNodeInput {
  title?: string;
  summary?: string;
  type?: NodeType;
  status?: NodeStatus;
  addAnchors?: AnchorValue[];
  removeAnchors?: AnchorValue[];
}

export interface UpdateEntryInput {
  content?: string;
  kind?: EntryKind;
  status?: EntryStatus;
  verified?: boolean;
}

@Injectable()
export class NodeService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly nodes: GraphNodeRepository,
    private readonly entries: NodeEntryRepository,
    private readonly anchors: NodeAnchorRepository,
    private readonly links: LinkRepository,
    private readonly views: NodeViewFactory,
  ) {}

  async get(ref: { id?: number; title?: string; project?: string }) {
    if (ref.id !== undefined) return this.detail(ref.id);
    if (!ref.title) {
      throw new BadRequestException('Give either a node id or a title');
    }
    const project = ref.project
      ? await this.projects.findByName(ref.project)
      : null;
    const node =
      (project && (await this.nodes.findByTitle(project.id, ref.title))) ??
      (await this.nodes.findByTitle(null, ref.title));
    if (!node) {
      throw new NotFoundException(
        `No node titled "${ref.title}". Use search to find it by keyword.`,
      );
    }
    return this.detail(node.id);
  }

  async save(input: SaveNodeInput) {
    const project = input.project
      ? await this.projects.findByName(input.project)
      : null;
    // A project that does not exist yet has no nodes to clash with.
    if (project || !input.project) {
      const scopeId = project?.id ?? null;
      const existing = await this.nodes.findByTitle(scopeId, input.title);
      if (existing) {
        return {
          created: false,
          reason:
            'A node with this title already exists. Add entries to it with add_entry instead.',
          node: await this.detail(existing.id),
        };
      }
      const similar = input.force
        ? []
        : await this.findSimilar(scopeId, input.title);
      if (similar.length) {
        return {
          created: false,
          reason:
            'Nodes with similar titles exist. Reuse one with add_entry, or call save_node again with force: true if this is really a different thing.',
          similar: similar.map(({ id, type, title, summary }) => ({
            id,
            type,
            title,
            summary,
          })),
        };
      }
    }

    const projectId = input.project
      ? (await this.projects.findOrCreate(input.project)).id
      : null;
    try {
      const id = await this.nodes.create({
        projectId,
        type: input.type,
        title: input.title,
        summary: input.summary,
        entries: input.entries ?? [],
        anchors: input.anchors ?? [],
      });
      return { created: true, node: await this.detail(id) };
    } catch (error) {
      if (DatabaseErrors.isUniqueViolation(error)) {
        throw new ConflictException(
          `A node titled "${input.title}" already exists`,
        );
      }
      throw error;
    }
  }

  async update(id: number, input: UpdateNodeInput) {
    await this.require(id);
    const { addAnchors = [], removeAnchors = [], ...fields } = input;
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    );
    if (
      !Object.keys(changes).length &&
      !addAnchors.length &&
      !removeAnchors.length
    ) {
      throw new BadRequestException('Nothing to update');
    }
    if (Object.keys(changes).length) {
      try {
        await this.nodes.update(id, changes);
      } catch (error) {
        if (DatabaseErrors.isUniqueViolation(error)) {
          throw new ConflictException(
            `Another node in this project is already titled "${input.title}"`,
          );
        }
        throw error;
      }
    }
    await this.anchors.remove(id, removeAnchors);
    await this.anchors.add(id, addAnchors);
    return this.detail(id);
  }

  async addEntry(nodeId: number, kind: EntryKind, content: string) {
    const node = await this.require(nodeId);
    if (node.status === NodeStatus.Archived) {
      throw new BadRequestException(
        `Node #${nodeId} is archived; restore it with update_node first`,
      );
    }
    const entryId = await this.entries.create(nodeId, kind, content);
    return { entryId, node: await this.detail(nodeId) };
  }

  async updateEntry(entryId: number, input: UpdateEntryInput) {
    const entry = await this.entries.findOne(entryId);
    if (!entry) throw new NotFoundException(`Entry #${entryId} not found`);
    const { verified, ...fields } = input;
    const changes: Parameters<NodeEntryRepository['update']>[1] =
      Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined),
      );
    // Rewriting an entry counts as verifying it.
    if (verified || input.content !== undefined) {
      changes.lastVerifiedAt = new Date();
    }
    if (!Object.keys(changes).length) {
      throw new BadRequestException('Nothing to update');
    }
    await this.entries.update(entryId, changes);
    return { entryId, node: await this.detail(entry.nodeId) };
  }

  private async require(id: number): Promise<GraphNode> {
    const node = await this.nodes.findOne(id);
    if (!node) throw new NotFoundException(`Node #${id} not found`);
    return node;
  }

  private async detail(id: number) {
    const node = await this.require(id);
    return this.views.detail(node, await this.links.findForNode(id));
  }

  private async findSimilar(projectId: number | null, title: string) {
    const candidates = await this.nodes.findTitlesInScope(projectId);
    return candidates
      .filter((node) => this.isSimilarTitle(node.title, title))
      .slice(0, 5);
  }

  // True when every word of the shorter title has a counterpart in the longer one ("Auth" vs "Auth service").
  private isSimilarTitle(a: string, b: string): boolean {
    const [short, long] = [this.words(a), this.words(b)].sort(
      (x, y) => x.length - y.length,
    );
    return (
      short.length > 0 &&
      short.every((word) =>
        long.some(
          (other) =>
            word === other ||
            (Math.min(word.length, other.length) >= 4 &&
              (word.startsWith(other) || other.startsWith(word))),
        ),
      )
    );
  }

  private words(title: string): string[] {
    return title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  }
}
