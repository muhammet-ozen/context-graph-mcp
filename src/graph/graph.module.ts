import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GraphController } from './controllers/graph.controller.js';
import { HooksController } from './controllers/hooks.controller.js';
import { GraphNode } from './entities/graph-node.entity.js';
import { Link } from './entities/link.entity.js';
import { NodeAnchor } from './entities/node-anchor.entity.js';
import { NodeEntry } from './entities/node-entry.entity.js';
import { Project } from './entities/project.entity.js';
import { GraphNodeRepository } from './repositories/graph-node.repository.js';
import { LinkRepository } from './repositories/link.repository.js';
import { NodeAnchorRepository } from './repositories/node-anchor.repository.js';
import { NodeEntryRepository } from './repositories/node-entry.repository.js';
import { ProjectRepository } from './repositories/project.repository.js';
import { GraphExportService } from './services/graph-export.service.js';
import { GraphQueryService } from './services/graph-query.service.js';
import { HookContextService } from './services/hook-context.service.js';
import { LinkService } from './services/link.service.js';
import { NodeViewFactory } from './services/node-view.factory.js';
import { NodeService } from './services/node.service.js';
import { ProjectService } from './services/project.service.js';
import { GraphReadTools } from './tools/graph-read.tools.js';
import { GraphWriteTools } from './tools/graph-write.tools.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, GraphNode, NodeEntry, NodeAnchor, Link]),
  ],
  controllers: [GraphController, HooksController],
  providers: [
    ProjectRepository,
    GraphNodeRepository,
    NodeEntryRepository,
    NodeAnchorRepository,
    LinkRepository,
    NodeViewFactory,
    ProjectService,
    NodeService,
    LinkService,
    GraphQueryService,
    GraphExportService,
    HookContextService,
    GraphReadTools,
    GraphWriteTools,
  ],
})
export class GraphModule {}
