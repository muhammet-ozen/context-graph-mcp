import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import {
  AnchorKind,
  EntryKind,
  EntryStatus,
  NodeStatus,
  NodeType,
} from '../../../../src/graph/graph.enums.js';
import { NodeService } from '../../../../src/graph/services/node.service.js';
import { GraphTesting } from '../../support/graph-testing.js';

describe('NodeService', () => {
  let moduleRef: TestingModule;
  let nodes: NodeService;

  beforeEach(async () => {
    moduleRef = await GraphTesting.createModule();
    nodes = moduleRef.get(NodeService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  const component = (title: string, extra = {}) => ({
    project: 'billing',
    type: NodeType.Component,
    title,
    summary: `${title} summary`,
    ...extra,
  });

  it('creates a node with its entries and anchors, creating the project', async () => {
    const result = await nodes.save(
      component('Invoice service', {
        entries: [
          { kind: EntryKind.Note, content: 'Finalization is idempotent' },
          { kind: EntryKind.Instruction, content: 'Keep the number format' },
        ],
        anchors: [{ kind: AnchorKind.File, value: 'src/invoice.service.ts' }],
      }),
    );

    expect(result.created).toBe(true);
    expect(result.node).toMatchObject({
      title: 'Invoice service',
      project: 'billing',
      status: 'active',
      instructions: [{ content: 'Keep the number format' }],
      notes: [{ content: 'Finalization is idempotent' }],
      anchors: [{ kind: 'file', value: 'src/invoice.service.ts' }],
    });
    expect(
      await nodes.get({ title: 'Invoice service', project: 'billing' }),
    ).toMatchObject({ id: result.node!.id });
  });

  it('returns the existing node instead of duplicating a title', async () => {
    const first = await nodes.save(component('Invoice service'));
    const second = await nodes.save(component('Invoice service'));

    expect(second.created).toBe(false);
    expect(second.node?.id).toBe(first.node!.id);
  });

  it('holds back a similar title unless forced', async () => {
    await nodes.save(component('Auth'));

    const held = await nodes.save(component('Auth service'));
    expect(held.created).toBe(false);
    expect(held.similar).toEqual([expect.objectContaining({ title: 'Auth' })]);
    expect((await nodes.save(component('Authentication'))).created).toBe(false);

    const forced = await nodes.save(component('Auth service', { force: true }));
    expect(forced.created).toBe(true);
  });

  it('does not treat titles sharing one common word as similar', async () => {
    await nodes.save(component('Invoice service'));
    expect((await nodes.save(component('Refund service'))).created).toBe(true);
  });

  it('allows the same title in another project and globally', async () => {
    await nodes.save(component('Auth'));
    expect(
      (await nodes.save(component('Auth', { project: 'other' }))).created,
    ).toBe(true);
    expect(
      (await nodes.save(component('Auth', { project: undefined }))).created,
    ).toBe(true);
  });

  it('finds a global node by title from inside a project', async () => {
    await nodes.save(component('Naming rules', { project: undefined }));
    expect(
      await nodes.get({ title: 'Naming rules', project: 'billing' }),
    ).toMatchObject({ title: 'Naming rules', project: null });
  });

  it('adds, rewrites, verifies and archives entries', async () => {
    const { node } = await nodes.save(component('Ledger'));
    const added = await nodes.addEntry(
      node!.id,
      EntryKind.Note,
      'Uses double entry',
    );
    expect(added.node.notes).toEqual([
      expect.objectContaining({ content: 'Uses double entry', verified: null }),
    ]);

    const rewritten = await nodes.updateEntry(added.entryId, {
      content: 'Uses double-entry bookkeeping',
      kind: EntryKind.Instruction,
    });
    expect(rewritten.node.notes).toEqual([]);
    expect(rewritten.node.instructions).toEqual([
      expect.objectContaining({
        content: 'Uses double-entry bookkeeping',
        verified: new Date().toISOString().slice(0, 10),
      }),
    ]);

    const archived = await nodes.updateEntry(added.entryId, {
      status: EntryStatus.Archived,
    });
    expect(archived.node.instructions).toEqual([]);
    await expect(nodes.updateEntry(added.entryId, {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('updates fields and anchors, and reports a title clash', async () => {
    const { node } = await nodes.save(
      component('Ledger', {
        anchors: [{ kind: AnchorKind.File, value: 'old.ts' }],
      }),
    );
    await nodes.save(component('Invoice service'));

    const updated = await nodes.update(node!.id, {
      summary: 'Records money movements',
      status: NodeStatus.Superseded,
      addAnchors: [{ kind: AnchorKind.File, value: 'new.ts' }],
      removeAnchors: [{ kind: AnchorKind.File, value: 'old.ts' }],
    });
    expect(updated).toMatchObject({
      summary: 'Records money movements',
      status: 'superseded',
      anchors: [{ kind: 'file', value: 'new.ts' }],
    });

    await expect(
      nodes.update(node!.id, { title: 'Invoice service' }),
    ).rejects.toThrow(ConflictException);
    await expect(nodes.update(node!.id, {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses entries on an archived node and reports missing ones', async () => {
    const { node } = await nodes.save(component('Ledger'));
    await nodes.update(node!.id, { status: NodeStatus.Archived });

    await expect(
      nodes.addEntry(node!.id, EntryKind.Note, 'late'),
    ).rejects.toThrow(BadRequestException);
    await expect(nodes.get({ id: 999 })).rejects.toThrow(NotFoundException);
    await expect(nodes.get({ title: 'Nope' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(nodes.updateEntry(999, { verified: true })).rejects.toThrow(
      NotFoundException,
    );
  });
});
