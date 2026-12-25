import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LinkType } from '../graph.enums.js';
import { GraphNodeRepository } from '../repositories/graph-node.repository.js';
import { LinkRepository } from '../repositories/link.repository.js';
import { NodeViewFactory } from './node-view.factory.js';

export interface LinkInput {
  sourceId: number;
  targetId: number;
  type: LinkType;
  note?: string;
  remove?: boolean;
}

@Injectable()
export class LinkService {
  constructor(
    private readonly nodes: GraphNodeRepository,
    private readonly links: LinkRepository,
    private readonly views: NodeViewFactory,
  ) {}

  async link(input: LinkInput) {
    const { sourceId, targetId, type } = input;
    if (sourceId === targetId) {
      throw new BadRequestException('A node cannot link to itself');
    }
    for (const id of [sourceId, targetId]) {
      if (!(await this.nodes.findOne(id))) {
        throw new NotFoundException(`Node #${id} not found`);
      }
    }
    if (input.remove) {
      return { removed: await this.links.remove(sourceId, targetId, type) };
    }
    await this.links.save(sourceId, targetId, type, input.note ?? null);
    const link = (await this.links.findForNode(sourceId)).find(
      (candidate) =>
        candidate.sourceId === sourceId &&
        candidate.targetId === targetId &&
        candidate.type === type,
    );
    return { linked: link ? this.views.sentence(link) : null };
  }
}
