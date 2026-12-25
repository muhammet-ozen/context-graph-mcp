import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NodeAnchor } from '../entities/node-anchor.entity.js';
import { AnchorKind } from '../graph.enums.js';

export interface AnchorValue {
  kind: AnchorKind;
  value: string;
}

@Injectable()
export class NodeAnchorRepository {
  constructor(
    @InjectRepository(NodeAnchor)
    private readonly anchors: Repository<NodeAnchor>,
  ) {}

  // Anchors the node already has are skipped.
  async add(nodeId: number, anchors: AnchorValue[]): Promise<void> {
    if (!anchors.length) return;
    await this.anchors
      .createQueryBuilder()
      .insert()
      .values(anchors.map((anchor) => ({ ...anchor, nodeId })))
      .orIgnore()
      .execute();
  }

  async remove(nodeId: number, anchors: AnchorValue[]): Promise<void> {
    for (const { kind, value } of anchors) {
      await this.anchors.delete({ nodeId, kind, value });
    }
  }
}
