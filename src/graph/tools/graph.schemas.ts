import * as z from 'zod';
import {
  AnchorKind,
  EntryKind,
  EntryStatus,
  LinkType,
  NodeStatus,
  NodeType,
} from '../graph.enums.js';

const project = z
  .string()
  .min(1)
  .describe('Project name, normally the repository name');
const nodeId = z.number().int().positive();
const anchor = z.object({
  kind: z.enum(AnchorKind),
  value: z
    .string()
    .min(1)
    .describe('File path relative to the repo root, repo name, URL or symbol'),
});
const entry = z.object({
  kind: z
    .enum(EntryKind)
    .describe(
      'instruction: something that must be followed when touching this node. note: background knowledge.',
    ),
  content: z.string().min(1).describe('One self-contained fact or instruction'),
});

export const getIndexSchema = z.object({
  project: project
    .optional()
    .describe(
      'Limit to this project plus global nodes. Omit to list every project.',
    ),
});

export const searchSchema = z.object({
  query: z.string().min(1).describe('Keywords to look for'),
  project: project
    .optional()
    .describe('Limit to this project plus global nodes'),
  type: z.enum(NodeType).optional(),
  limit: z.number().int().min(1).max(50).optional().describe('Default 10'),
});

export const getNodeSchema = z.object({
  id: nodeId.optional().describe('Node id, as shown in the index or search'),
  title: z
    .string()
    .min(1)
    .optional()
    .describe('Exact title, when the id is not known'),
  project: project
    .optional()
    .describe(
      'Where to look for the title first; global nodes are checked too',
    ),
});

export const impactSchema = z.object({
  nodeId: nodeId.optional().describe('Start from this node'),
  file: z
    .string()
    .min(1)
    .optional()
    .describe('Or start from every node anchored to this file path'),
  project: project
    .optional()
    .describe('With file: limit to this project plus global nodes'),
  hops: z
    .number()
    .int()
    .min(1)
    .max(4)
    .optional()
    .describe('How many links to follow outwards. Default 2.'),
  direction: z
    .enum(['affected', 'dependencies', 'both'])
    .optional()
    .describe(
      'affected: nodes that rely on the start and may break. dependencies: nodes the start relies on. Default both.',
    ),
  linkTypes: z
    .array(z.enum(LinkType))
    .min(1)
    .optional()
    .describe('Default: depends_on, decided_by and related_to'),
});

export const saveNodeSchema = z.object({
  project: project
    .optional()
    .describe(
      'Project the node belongs to, created if new. Omit for a global node that applies everywhere.',
    ),
  type: z
    .enum(NodeType)
    .describe(
      'component: a part of the system. decision: a choice and its reason. constraint: a limit that must hold. rule: a business or process rule. topic: anything else.',
    ),
  title: z.string().min(1).max(120).describe('Short, specific name'),
  summary: z
    .string()
    .min(1)
    .max(300)
    .describe('One line saying what this is; shown in the session index'),
  entries: z.array(entry).optional().describe('First notes and instructions'),
  anchors: z
    .array(anchor)
    .optional()
    .describe('Files, repos, URLs or symbols this node is about'),
  force: z
    .boolean()
    .optional()
    .describe('Create even though similarly titled nodes exist'),
});

export const updateNodeSchema = z.object({
  id: nodeId,
  title: z.string().min(1).max(120).optional(),
  summary: z.string().min(1).max(300).optional(),
  type: z.enum(NodeType).optional(),
  status: z
    .enum(NodeStatus)
    .optional()
    .describe(
      'archived hides the node; superseded marks it replaced; active restores it',
    ),
  addAnchors: z.array(anchor).optional(),
  removeAnchors: z.array(anchor).optional(),
});

export const addEntrySchema = z.object({
  nodeId,
  kind: entry.shape.kind,
  content: entry.shape.content,
});

export const updateEntrySchema = z.object({
  entryId: z.number().int().positive(),
  content: z.string().min(1).optional().describe('Replacement text'),
  kind: z.enum(EntryKind).optional(),
  status: z
    .enum(EntryStatus)
    .optional()
    .describe('archived retires an entry that is no longer true'),
  verified: z
    .boolean()
    .optional()
    .describe('true marks the entry as checked and still correct today'),
});

export const linkNodesSchema = z.object({
  sourceId: nodeId,
  targetId: nodeId,
  type: z
    .enum(LinkType)
    .describe(
      'Read as "source <type> target": depends_on (a change to target can affect source), decided_by (target is the decision behind source), supersedes (source replaces target), related_to (loose, no direction).',
    ),
  note: z.string().min(1).optional().describe('Why the link exists'),
  remove: z.boolean().optional().describe('true removes the link instead'),
});

export type GetIndexInput = z.infer<typeof getIndexSchema>;
export type SearchInput = z.infer<typeof searchSchema>;
export type GetNodeInput = z.infer<typeof getNodeSchema>;
export type ImpactToolInput = z.infer<typeof impactSchema>;
export type SaveNodeToolInput = z.infer<typeof saveNodeSchema>;
export type UpdateNodeToolInput = z.infer<typeof updateNodeSchema>;
export type AddEntryInput = z.infer<typeof addEntrySchema>;
export type UpdateEntryToolInput = z.infer<typeof updateEntrySchema>;
export type LinkNodesInput = z.infer<typeof linkNodesSchema>;
