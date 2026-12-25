import { Injectable, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GraphNodeRepository } from '../repositories/graph-node.repository.js';
import { LinkRepository } from '../repositories/link.repository.js';
import { ProjectRepository } from '../repositories/project.repository.js';

@Injectable()
export class GraphExportService {
  private template?: string;

  constructor(
    private readonly projects: ProjectRepository,
    private readonly nodes: GraphNodeRepository,
    private readonly links: LinkRepository,
  ) {}

  async renderHtml(projectName?: string): Promise<string> {
    const graph = await this.loadGraph(projectName);
    // Escape "<" so stored text cannot close the script tag.
    const json = JSON.stringify(graph).replaceAll('<', '\\u003c');
    return this.loadTemplate().replace('__GRAPH_DATA__', () => json);
  }

  private async loadGraph(projectName?: string) {
    const project = projectName
      ? await this.projects.findByName(projectName)
      : null;
    if (projectName && !project) {
      throw new NotFoundException(`Project "${projectName}" not found`);
    }

    const nodes = await this.nodes.findVisible(project?.id);
    const links = await this.links.findAmong(nodes.map((node) => node.id));
    const projects = await this.projects.findAll();

    return {
      generatedAt: new Date().toISOString(),
      project: project?.name ?? null,
      projects: projects.map(({ id, name }) => ({ id, name })),
      nodes: nodes.map((node) => ({
        id: node.id,
        projectId: node.projectId,
        type: node.type,
        title: node.title,
        summary: node.summary,
        status: node.status,
        entries: node.entries.map((entry) => ({
          kind: entry.kind,
          content: entry.content,
          updatedAt: entry.updatedAt,
          lastVerifiedAt: entry.lastVerifiedAt,
        })),
        anchors: node.anchors.map(({ kind, value }) => ({ kind, value })),
      })),
      links: links.map(({ sourceId, targetId, type, note }) => ({
        sourceId,
        targetId,
        type,
        note,
      })),
    };
  }

  private loadTemplate(): string {
    this.template ??= readFileSync(
      join(
        import.meta.dirname,
        '..',
        'templates',
        'graph-export.template.html',
      ),
      'utf8',
    );
    return this.template;
  }
}
