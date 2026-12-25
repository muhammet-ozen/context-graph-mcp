import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { EntryKind, EntryStatus } from '../graph.enums.js';
import { GraphNode } from './graph-node.entity.js';

@Entity('node_entries')
@Index('ix_node_entries_node', ['nodeId'])
export class NodeEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'node_id', type: 'integer' })
  nodeId: number;

  @ManyToOne(() => GraphNode, (node) => node.entries, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'node_id' })
  node: Relation<GraphNode>;

  @Column({ type: 'text' })
  kind: EntryKind;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'text', default: EntryStatus.Active })
  status: EntryStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @Column({ name: 'last_verified_at', type: 'datetime', nullable: true })
  lastVerifiedAt: Date | null;
}
