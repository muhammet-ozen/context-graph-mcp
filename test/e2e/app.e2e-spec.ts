import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('boots and applies the migrations', async () => {
    const tables = await app
      .get(DataSource)
      .query<{ name: string }[]>(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('projects', 'nodes', 'node_entries', 'node_anchors', 'links') ORDER BY name`,
      );

    expect(tables.map((table) => table.name)).toEqual([
      'links',
      'node_anchors',
      'node_entries',
      'nodes',
      'projects',
    ]);
  });
});
