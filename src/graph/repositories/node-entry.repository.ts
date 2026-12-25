import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NodeEntry } from '../entities/node-entry.entity.js';
import { EntryKind } from '../graph.enums.js';

@Injectable()
export class NodeEntryRepository {
  constructor(
    @InjectRepository(NodeEntry)
    private readonly entries: Repository<NodeEntry>,
  ) {}

  findOne(id: number): Promise<NodeEntry | null> {
    return this.entries.findOneBy({ id });
  }

  async create(nodeId: number, kind: EntryKind, content: string) {
    const result = await this.entries.insert({ nodeId, kind, content });
    return result.identifiers[0].id as number;
  }

  async update(
    id: number,
    changes: Partial<
      Pick<NodeEntry, 'content' | 'kind' | 'status' | 'lastVerifiedAt'>
    >,
  ): Promise<boolean> {
    const result = await this.entries.update({ id }, changes);
    return Boolean(result.affected);
  }
}
