import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { GraphQueryService } from '../services/graph-query.service.js';
import { NodeService } from '../services/node.service.js';
import {
  type GetIndexInput,
  type GetNodeInput,
  type ImpactToolInput,
  type SearchInput,
  getIndexSchema,
  getNodeSchema,
  impactSchema,
  searchSchema,
} from './graph.schemas.js';

@Injectable()
export class GraphReadTools {
  private static readonly readOnly = {
    readOnlyHint: true,
    openWorldHint: false,
  };

  constructor(
    private readonly queries: GraphQueryService,
    private readonly nodes: NodeService,
  ) {}

  @Tool({
    name: 'get_index',
    description:
      'List every saved node as one line (id, type, title, summary, instruction count). Call this at the start of a session, or after context was compacted, to see what knowledge exists before working.',
    inputSchema: getIndexSchema,
    annotations: GraphReadTools.readOnly,
  })
  getIndex({ project }: GetIndexInput) {
    return this.queries.index(project);
  }

  @Tool({
    name: 'search',
    description:
      'Full-text search over node titles, summaries, notes and instructions. Use it to check whether something is already saved before creating a node, or to find knowledge about a topic.',
    inputSchema: searchSchema,
    annotations: GraphReadTools.readOnly,
  })
  search({ query, ...options }: SearchInput) {
    return this.queries.search(query, options);
  }

  @Tool({
    name: 'get_node',
    description:
      'Read one node in full: its instructions (which must be followed), notes, anchors and direct links.',
    inputSchema: getNodeSchema,
    annotations: GraphReadTools.readOnly,
  })
  getNode(input: GetNodeInput) {
    return this.nodes.get(input);
  }

  @Tool({
    name: 'impact',
    description:
      'Call this BEFORE changing code or a decision. Give the file you are about to edit, or a node id. Returns the start nodes in full, the nodes that rely on them and may break ("affected"), and the nodes they rely on ("dependencies"), each with its instructions. Follow every instruction returned.',
    inputSchema: impactSchema,
    annotations: GraphReadTools.readOnly,
  })
  impact(input: ImpactToolInput) {
    return this.queries.impact(input);
  }
}
