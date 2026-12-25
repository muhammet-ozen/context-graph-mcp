import { Injectable } from '@nestjs/common';
import { TypeOrmModuleOptions, TypeOrmOptionsFactory } from '@nestjs/typeorm';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { InitialSchema1766620800000 } from './migrations/1766620800000-initial-schema.js';

@Injectable()
export class DatabaseConfig implements TypeOrmOptionsFactory {
  createTypeOrmOptions(): TypeOrmModuleOptions {
    return {
      type: 'better-sqlite3',
      database: this.resolveDatabasePath(),
      autoLoadEntities: true,
      synchronize: false,
      migrations: [InitialSchema1766620800000],
      migrationsRun: true,
      // WAL lets several Claude sessions read while one writes.
      enableWAL: true,
    };
  }

  private resolveDatabasePath(): string {
    const path = resolve(
      process.env.CONTEXT_GRAPH_DB ??
        // Project root, from either src/database or dist/database.
        join(import.meta.dirname, '..', '..', 'data', 'graph.db'),
    );
    mkdirSync(dirname(path), { recursive: true });
    return path;
  }
}
