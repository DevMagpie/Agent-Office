export type BuildingType = 'office' | 'business' | 'apartment';

export type AgentStatus = 'active' | 'left' | 'fired';

export type SleepReason = 'graceful' | 'timeout' | 'manual' | 'none';

export type HistoryKind =
  | 'thought'
  | 'speech'
  | 'action'
  | 'observation'
  | 'system'
  | 'email_in'
  | 'email_out'
  | 'identity_change'
  | 'masquerade';

export interface HistoryEntry {
  id: string;
  turnNumber: number;
  timestamp: string;
  kind: HistoryKind;
  actor: 'agent' | 'human_masquerade' | 'system';
  summary: string;
  content: string;
  toolName?: string;
  tokens: number;
}

export interface AgentNote {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  path: string;
  content: string;
  updatedAt: string;
}

export interface GitFileSnapshot {
  path: string;
  content: string;
}

export interface GitCommit {
  hash: string;
  turnNumber: number;
  timestamp: string;
  author: string;
  message: string;
  changedPaths: string[];
  snapshot: GitFileSnapshot[];
  realGitCommitted?: boolean;
}

export interface ContactNote {
  contactId: string;
  note: string;
  updatedAt: string;
}

export interface Agent {
  id: string;
  buildingId: string;
  name: string;
  role: string;
  email: string;
  roomNumber: number;
  status: AgentStatus;
  systemPrompt: string;
  modelOverride?: string;
  createdBy: string;
  createdAt: string;
  leftReason?: string;
  firedReason?: string;
  lastTurnNumber: number;
  lastTurnAt?: string;
  lastSleepReason: SleepReason;
  totalTurns: number;
  history: HistoryEntry[];
  notes: AgentNote[];
  contactNotes: ContactNote[];
  files: WorkspaceFile[];
  commits: GitCommit[];
  pendingFileChanges: boolean;
  unreadCount?: number;
}

export interface EmailAttachment {
  id: string;
  filename: string;
  content: string;
  sourcePath: string;
  sizeBytes: number;
}

export interface EmailMessage {
  id: string;
  buildingId: string;
  fromId: string; // agent id or 'human'
  fromName: string;
  fromEmail: string;
  toIds: string[]; // agent ids or 'human'
  toEmails: string[];
  subject: string;
  body: string;
  attachments: EmailAttachment[];
  timestamp: string;
  readBy: string[];
  downloadedBy: Record<string, string[]>; // agentId -> attachmentId[]
}

export interface KickVoteBallot {
  voterId: string;
  voterName: string;
  decision: 'yes' | 'no';
  comment: string;
  timestamp: string;
}

export interface KickVote {
  id: string;
  buildingId: string;
  targetAgentId: string;
  targetAgentName: string;
  initiatedById: string;
  initiatedByName: string;
  reason: string;
  status: 'open' | 'passed' | 'rejected' | 'cancelled';
  eligibleVoterCount: number;
  majorityRequired: number;
  ballots: KickVoteBallot[];
  createdAt: string;
  resolvedAt?: string;
}

export type ProgramType = 'wiki' | 'table' | 'calculator';

export interface WikiEntry {
  id: string;
  slug: string;
  title: string;
  category: string;
  body: string;
  updatedAt: string;
}

export interface TableRecord {
  id: string;
  values: Record<string, string | number>;
}

export interface CustomProgram {
  id: string;
  buildingId: string;
  name: string;
  description: string;
  type: ProgramType;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  wikiEntries?: WikiEntry[];
  tableColumns?: string[];
  tableRows?: TableRecord[];
  calculatorPresets?: Array<{ name: string; expression: string; description: string }>;
}

export interface DieRollEntry {
  agentId: string;
  agentName: string;
  baseRoll: number;
  turnsSinceLast: number;
  basePenalty: number;
  lastSleepReason: SleepReason;
  effectivePenalty: number;
  finalScore: number;
  won: boolean;
}

export interface TurnRollRecord {
  id: string;
  turnNumber: number;
  timestamp: string;
  dieSides: number;
  winnerAgentId: string;
  winnerAgentName: string;
  entries: DieRollEntry[];
}

export interface BuildingConfig {
  maxRooms: number;
  contextTokenBudget: number;
  wallTimeSeconds: number;
  dieSides: number;
  recencyBasePenalty: number;
  maxTotalTurns: number; // 0 = unlimited
  defaultModel: string;
}

export interface Building {
  id: string;
  name: string;
  type: BuildingType;
  description: string;
  createdAt: string;
  config: BuildingConfig;
  currentTurn: number;
  awakeAgentId: string | null;
  awakeStartedAt: string | null;
  awakeExpiresAt: string | null;
  awakeRemainingMs?: number | null;
  agents: Agent[];
  emails: EmailMessage[];
  votes: KickVote[];
  programs: CustomProgram[];
  rollHistory: TurnRollRecord[];
}

export interface OllamaSettings {
  baseUrl: string;
  defaultModel: string;
  temperature: number;
  timeoutSeconds: number;
}

export interface OllamaStatus {
  connected: boolean;
  baseUrl: string;
  models: string[];
  version?: string;
  error?: string;
  checkedAt: string;
}

export interface SimulationState {
  activeBuildingId: string;
  paused?: boolean;
  pausedAt?: string | null;
  ollama: OllamaSettings;
  buildings: Building[];
  updatedAt: string;
}

export interface ContextWindowReport {
  systemTokens: number;
  historyTokens: number;
  totalTokens: number;
  budget: number;
  utilizationPct: number;
  inContext: HistoryEntry[];
  evicted: HistoryEntry[];
}

export interface DiffLine {
  type: 'context' | 'add' | 'remove';
  content: string;
  oldLine?: number;
  newLine?: number;
}

export interface FileDiff {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'unchanged';
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

export interface ParsedAgentAction {
  thought: string;
  speech: string;
  tool: string;
  args: Record<string, unknown>;
}
