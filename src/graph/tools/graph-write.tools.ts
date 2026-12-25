import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { LinkService } from '../services/link.service.js';
import { NodeService } from '../services/node.service.js';
import {
  type AddEntryInput,
  type LinkNodesInput,
  type SaveNodeToolInput,
  type UpdateEntryToolInput,
  type UpdateNodeToolInput,
  addEntrySchema,
  linkNodesSchema,
  saveNodeSchema,
  updateEntrySchema,
  updateNodeSchema,
} from './graph.schemas.js';

@Injectable()
export class GraphWriteTools {
  private static readonly additive = {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  };

  constructor(
    private readonly nodes: NodeService,
    private readonly links: LinkService,
  ) {}

  @Tool({
    name: 'save_node',
    description:
      'Create a node for a distinct thing worth remembering across sessions: a component, decision, constraint or rule. Save only what cannot be recovered by reading the code. If a node with the same or a similar title exists, nothing is created and the matches are returned so you can add to one of them instead. A further fact about an existing thing belongs in add_entry, not a new node.',
    inputSchema: saveNodeSchema,
    annotations: GraphWriteTools.additive,
  })
  saveNode(input: SaveNodeToolInput) {
    return this.nodes.save(input);
  }

  @Tool({
    name: 'update_node',
    description:
      "Change a node's title, summary, type or status, or add and remove its anchors. Set status to archived to retire a node; nodes are never deleted.",
    inputSchema: updateNodeSchema,
    annotations: { ...GraphWriteTools.additive, idempotentHint: true },
  })
  updateNode({ id, ...changes }: UpdateNodeToolInput) {
    return this.nodes.update(id, changes);
  }

  @Tool({
    name: 'add_entry',
    description:
      'Add one note or instruction to an existing node. Use this for another fact about the same thing (same files, same links). Returns the node with all its current entries: if one of them already says this, or is now wrong, fix it with update_entry instead of leaving both.',
    inputSchema: addEntrySchema,
    annotations: GraphWriteTools.additive,
  })
  addEntry({ nodeId, kind, content }: AddEntryInput) {
    return this.nodes.addEntry(nodeId, kind, content);
  }

  @Tool({
    name: 'update_entry',
    description:
      'Replace the text of an entry when the fact changed, archive it when it is no longer true, or mark it verified when you have confirmed it still holds.',
    inputSchema: updateEntrySchema,
    annotations: { ...GraphWriteTools.additive, idempotentHint: true },
  })
  updateEntry({ entryId, ...changes }: UpdateEntryToolInput) {
    return this.nodes.updateEntry(entryId, changes);
  }

  @Tool({
    name: 'link_nodes',
    description:
      'Connect two nodes, or remove a connection. Links are what make impact work, so link a node to what it depends on and to the decision behind it. Linking the same pair and type again just updates the note.',
    inputSchema: linkNodesSchema,
    annotations: { ...GraphWriteTools.additive, idempotentHint: true },
  })
  linkNodes(input: LinkNodesInput) {
    return this.links.link(input);
  }
}
