import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { LinkType } from '../graph.enums.js';
import { GraphNode } from './graph-node.entity.js';

@Entity('links')
@Index('uq_links_source_target_type', ['sourceId', 'targetId', 'type'], {
  unique: true,
})
@Index('ix_links_target', ['targetId'])
@Check('ck_links_no_self_link', '"source_id" <> "target_id"')
export class Link {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'source_id', type: 'integer' })
  sourceId: number;

  @ManyToOne(() => GraphNode, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'source_id' })
  source: Relation<GraphNode>;

  @Column({ name: 'target_id', type: 'integer' })
  targetId: number;

  @ManyToOne(() => GraphNode, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_id' })
  target: Relation<GraphNode>;

  // "source depends_on target": a change to target can affect source.
  @Column({ type: 'text' })
  type: LinkType;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
