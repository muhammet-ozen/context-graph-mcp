import { Injectable } from '@nestjs/common';
import { ProjectScope } from '../repositories/graph-node.repository.js';
import { ProjectRepository } from '../repositories/project.repository.js';

@Injectable()
export class ProjectService {
  constructor(private readonly projects: ProjectRepository) {}

  // No name: every project. Unknown name: global nodes only, since the project has none yet.
  async scope(name?: string): Promise<ProjectScope> {
    if (!name) return undefined;
    return (await this.projects.findByName(name))?.id ?? null;
  }

  async names(): Promise<Map<number, string>> {
    const projects = await this.projects.findAll();
    return new Map(projects.map((project) => [project.id, project.name]));
  }
}
