import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InitialSchema1766620800000 } from '../../../src/database/migrations/1766620800000-initial-schema.js';
import { GraphModule } from '../../../src/graph/graph.module.js';

export class GraphTesting {
  // The graph module on a fresh in-memory database.
  static createModule(): Promise<TestingModule> {
    return Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'better-sqlite3',
          database: ':memory:',
          autoLoadEntities: true,
          migrations: [InitialSchema1766620800000],
          migrationsRun: true,
        }),
        GraphModule,
      ],
    }).compile();
  }
}
