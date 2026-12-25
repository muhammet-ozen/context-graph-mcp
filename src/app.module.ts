import { Module } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseConfig } from './database/database.config.js';
import { GraphModule } from './graph/graph.module.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useClass: DatabaseConfig }),
    McpModule.forRoot({
      name: 'context-graph',
      version: '0.0.1',
      title: 'Context graph',
      instructions:
        'Long-lived project knowledge stored as linked nodes: components, decisions, constraints and rules, each with notes and instructions. ' +
        'At the start of a session, and after context is compacted, call get_index for the current project. ' +
        'Before editing a file or changing a decision, call impact and follow the instructions it returns. ' +
        'When the user states something worth keeping, or before context is compacted, save it: add_entry for another fact about an existing node, save_node for a new thing, link_nodes to record what depends on what. ' +
        'Save only what cannot be recovered by reading the code.',
      // Only local clients may call the endpoint.
      http: { allowedHosts: ['localhost', '127.0.0.1', '[::1]'] },
    }),
    GraphModule,
  ],
})
export class AppModule {}
