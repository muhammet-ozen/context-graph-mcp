export enum NodeType {
  Decision = 'decision',
  Constraint = 'constraint',
  Rule = 'rule',
  Component = 'component',
  Topic = 'topic',
}

export enum NodeStatus {
  Active = 'active',
  Superseded = 'superseded',
  Archived = 'archived',
}

export enum EntryKind {
  Note = 'note',
  Instruction = 'instruction',
}

export enum EntryStatus {
  Active = 'active',
  Archived = 'archived',
}

export enum LinkType {
  DependsOn = 'depends_on',
  DecidedBy = 'decided_by',
  Supersedes = 'supersedes',
  RelatedTo = 'related_to',
}

export enum AnchorKind {
  File = 'file',
  Repo = 'repo',
  Url = 'url',
  Symbol = 'symbol',
}
