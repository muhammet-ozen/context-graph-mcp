import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../entities/project.entity.js';

@Injectable()
export class ProjectRepository {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  findAll(): Promise<Project[]> {
    return this.projects.find({ order: { name: 'ASC' } });
  }

  findByName(name: string): Promise<Project | null> {
    return this.projects.findOneBy({ name });
  }

  // Insert-or-ignore so two sessions naming a new project at once both succeed.
  async findOrCreate(name: string): Promise<Project> {
    await this.projects
      .createQueryBuilder()
      .insert()
      .values({ name })
      .orIgnore()
      .execute();
    return this.projects.findOneByOrFail({ name });
  }
}
