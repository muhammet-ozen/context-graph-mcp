import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { LinkType, NodeType } from '../../../../src/graph/graph.enums.js';
import { LinkService } from '../../../../src/graph/services/link.service.js';
import { NodeService } from '../../../../src/graph/services/node.service.js';
import { GraphTesting } from '../../support/graph-testing.js';

describe('LinkService', () => {
  let moduleRef: TestingModule;
  let links: LinkService;
  let nodes: NodeService;
  let api: number;
  let database: number;

  beforeEach(async () => {
    moduleRef = await GraphTesting.createModule();
    links = moduleRef.get(LinkService);
    nodes = moduleRef.get(NodeService);
    const create = async (title: string) =>
      (
        await nodes.save({
          type: NodeType.Component,
          title,
          summary: `${title} summary`,
        })
      ).node!.id;
    api = await create('API');
    database = await create('Database');
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('links two nodes and shows the link on both of them', async () => {
    const result = await links.link({
      sourceId: api,
      targetId: database,
      type: LinkType.DependsOn,
      note: 'Reads orders',
    });

    expect(result).toEqual({ linked: 'API depends on Database' });
    for (const id of [api, database]) {
      expect((await nodes.get({ id })).links).toEqual([
        expect.objectContaining({
          type: 'depends_on',
          sentence: 'API depends on Database',
          note: 'Reads orders',
          nodeId: id === api ? database : api,
        }),
      ]);
    }
  });

  it('updates the note instead of duplicating an existing link', async () => {
    const input = {
      sourceId: api,
      targetId: database,
      type: LinkType.DependsOn,
    };
    await links.link({ ...input, note: 'first' });
    await links.link({ ...input, note: 'second' });

    expect((await nodes.get({ id: api })).links).toEqual([
      expect.objectContaining({ note: 'second' }),
    ]);
  });

  it('keeps links of different types between the same pair apart', async () => {
    await links.link({
      sourceId: api,
      targetId: database,
      type: LinkType.DependsOn,
    });
    await links.link({
      sourceId: api,
      targetId: database,
      type: LinkType.RelatedTo,
    });

    expect((await nodes.get({ id: api })).links).toHaveLength(2);
  });

  it('removes a link, and says so when there was none', async () => {
    const input = {
      sourceId: api,
      targetId: database,
      type: LinkType.DependsOn,
    };
    await links.link(input);

    expect(await links.link({ ...input, remove: true })).toEqual({
      removed: true,
    });
    expect((await nodes.get({ id: api })).links).toEqual([]);
    expect(await links.link({ ...input, remove: true })).toEqual({
      removed: false,
    });
  });

  it('rejects self links and unknown nodes', async () => {
    await expect(
      links.link({ sourceId: api, targetId: api, type: LinkType.RelatedTo }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      links.link({ sourceId: api, targetId: 999, type: LinkType.DependsOn }),
    ).rejects.toThrow(NotFoundException);
  });
});
