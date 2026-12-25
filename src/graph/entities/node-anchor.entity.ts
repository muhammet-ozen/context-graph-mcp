import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { AnchorKind } from '../graph.enums.js';
import { GraphNode } from './graph-node.entity.js';

@Entity('node_anchors')
@Index('uq_node_anchors_node_kind_value', ['nodeId', 'kind', 'value'], {
  unique: true,
})
@Index('ix_node_anchors_kind_value', ['kind', 'value'])
export class NodeAnchor {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'node_id', type: 'integer' })
  nodeId: number;

  @ManyToOne(() => GraphNode, (node) => node.anchors, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'node_id' })
  node: Relation<GraphNode>;

  @Column({ type: 'text' })
  kind: AnchorKind;

  @Column({ type: 'text' })
  value: string;
}
