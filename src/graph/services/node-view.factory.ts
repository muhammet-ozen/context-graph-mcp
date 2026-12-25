import { Injectable } from '@nestjs/common';
import { GraphNode } from '../entities/graph-node.entity.js';
import { Link } from '../entities/link.entity.js';
import { NodeEntry } from '../entities/node-entry.entity.js';
import { EntryKind, LinkType } from '../graph.enums.js';

// Shapes nodes into the compact objects the tools return.
@Injectable()
export class NodeViewFactory {
  private readonly verbs: Record<LinkType, string> = {
    [LinkType.DependsOn]: 'depends on',
    [LinkType.DecidedBy]: 'is decided by',
    [LinkType.Supersedes]: 'supersedes',
    [LinkType.RelatedTo]: 'is related to',
  };

  summary(node: GraphNode) {
    return {
      id: node.id,
      type: node.type,
      title: node.title,
      summary: node.summary,
      status: node.status,
      project: node.project?.name ?? null,
    };
  }

  detail(node: GraphNode, links: Link[]) {
    return {
      ...this.summary(node),
      instructions: this.entries(node, EntryKind.Instruction),
      notes: this.entries(node, EntryKind.Note),
      anchors: node.anchors.map(({ kind, value }) => ({ kind, value })),
      links: links.map((link) => ({
        nodeId: link.sourceId === node.id ? link.targetId : link.sourceId,
        type: link.type,
        sentence: this.sentence(link),
        note: link.note,
      })),
    };
  }

  instructions(node: GraphNode): string[] {
    return node.entries
      .filter((entry) => entry.kind === EntryKind.Instruction)
      .map((entry) => entry.content);
  }

  sentence(link: Link): string {
    return `${link.source.title} ${this.verbs[link.type]} ${link.target.title}`;
  }

  private entries(node: GraphNode, kind: EntryKind) {
    return node.entries
      .filter((entry) => entry.kind === kind)
      .map((entry) => this.entry(entry));
  }

  private entry(entry: NodeEntry) {
    return {
      id: entry.id,
      content: entry.content,
      updated: this.day(entry.updatedAt),
      verified: entry.lastVerifiedAt ? this.day(entry.lastVerifiedAt) : null,
    };
  }

  private day(date: Date): string {
    return new Date(date).toISOString().slice(0, 10);
  }
}
