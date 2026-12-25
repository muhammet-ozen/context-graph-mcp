import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { NodeStatus, NodeType } from '../graph.enums.js';
import { NodeAnchor } from './node-anchor.entity.js';
import { NodeEntry } from './node-entry.entity.js';
import { Project } from './project.entity.js';

// Two partial indexes because SQLite treats NULL project ids as distinct.
@Entity('nodes')
@Index('uq_nodes_project_title', ['projectId', 'title'], {
  unique: true,
  where: '"project_id" IS NOT NULL',
})
@Index('uq_nodes_global_title', ['title'], {
  unique: true,
  where: '"project_id" IS NULL',
})
export class GraphNode {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'project_id', type: 'integer', nullable: true })
  projectId: number | null; // Null means the node is global.

  @ManyToOne(() => Project, (project) => project.nodes, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'project_id' })
  project: Relation<Project> | null;

  @Column({ type: 'text' })
  type: NodeType;

  @Column({ type: 'text' })
  title: string;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'text', default: NodeStatus.Active })
  status: NodeStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => NodeEntry, (entry) => entry.node)
  entries: Relation<NodeEntry[]>;

  @OneToMany(() => NodeAnchor, (anchor) => anchor.node)
  anchors: Relation<NodeAnchor[]>;
}
