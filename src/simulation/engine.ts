import type {
  Agent,
  Building,
  ContextWindowReport,
  CustomProgram,
  DieRollEntry,
  DiffLine,
  FileDiff,
  GitFileSnapshot,
  HistoryEntry,
  KickVote,
  ParsedAgentAction,
  SimulationState,
  SleepReason,
  TurnRollRecord,
} from './types';

export const HUMAN_ID = 'human';
export const HUMAN_NAME = 'Human Operator';
export const HUMAN_EMAIL = 'operator@quarters.local';

/** Deterministic approximate token estimator (~4 chars per token). */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

/**
 * Splits an agent's history into active context window vs evicted history.
 * The base system prompt ALWAYS stays pinned at the top and is never evicted.
 * Older entries vanish first (FIFO) when the context budget is exceeded.
 */
export function trimContextWindow(
  systemPrompt: string,
  history: HistoryEntry[],
  contextTokenBudget: number,
): ContextWindowReport {
  const budget = Math.max(64, Math.floor(contextTokenBudget));
  const systemTokens = estimateTokens(systemPrompt);
  const availableForHistory = Math.max(0, budget - systemTokens);

  const inContextReversed: HistoryEntry[] = [];
  let historyTokens = 0;
  let cutIndex = history.length;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    const entryTokens = entry.tokens || estimateTokens(`${entry.summary}\n${entry.content}`);
    if (historyTokens + entryTokens <= availableForHistory) {
      inContextReversed.push(entry);
      historyTokens += entryTokens;
      cutIndex = i;
    } else {
      break;
    }
  }

  const inContext = inContextReversed.reverse();
  const evicted = history.slice(0, cutIndex);
  const totalTokens = systemTokens + historyTokens;
  const utilizationPct = Math.min(100, Math.round((totalTokens / budget) * 100));

  return {
    systemTokens,
    historyTokens,
    totalTokens,
    budget,
    utilizationPct,
    inContext,
    evicted,
  };
}

/**
 * Calculates the recency penalty for an agent's turn roll.
 * More recently active agents receive a higher penalty.
 * Penalties are HALVED if the agent gracefully slept to release the GPU.
 */
export function calculateRecencyPenalty(
  currentTurn: number,
  lastTurnNumber: number,
  lastSleepReason: SleepReason,
  basePenalty: number,
): { turnsSinceLast: number; rawPenalty: number; effectivePenalty: number } {
  if (lastTurnNumber <= 0 || currentTurn <= 0) {
    return { turnsSinceLast: Number.POSITIVE_INFINITY, rawPenalty: 0, effectivePenalty: 0 };
  }

  const turnsSinceLast = Math.max(0, currentTurn - lastTurnNumber);
  // Penalty decays linearly over turns; turnsSinceLast === 0 means just went last turn.
  const decayWindow = 5;
  const rawPenalty =
    turnsSinceLast >= decayWindow
      ? 0
      : Math.max(0, Math.round(basePenalty * (1 - turnsSinceLast / decayWindow)));

  const effectivePenalty =
    lastSleepReason === 'graceful' ? Math.round((rawPenalty / 2) * 10) / 10 : rawPenalty;

  return { turnsSinceLast, rawPenalty, effectivePenalty };
}

/**
 * Rolls a die for every active agent, subtracts recency penalty (halved on graceful sleep),
 * and selects the single winning agent to wake up next.
 */
export function rollTurnDice(
  building: Pick<Building, 'agents' | 'currentTurn' | 'config'>,
  rng: () => number = Math.random,
): TurnRollRecord | null {
  const activeAgents = building.agents.filter((a) => a.status === 'active');
  if (activeAgents.length === 0) return null;

  const dieSides = Math.max(2, building.config.dieSides || 20);
  const nextTurnNumber = building.currentTurn + 1;

  const entries: DieRollEntry[] = activeAgents.map((agent) => {
    const baseRoll = Math.floor(rng() * dieSides) + 1;
    const { turnsSinceLast, rawPenalty, effectivePenalty } = calculateRecencyPenalty(
      building.currentTurn,
      agent.lastTurnNumber,
      agent.lastSleepReason,
      building.config.recencyBasePenalty,
    );
    const finalScore = Math.round((baseRoll - effectivePenalty) * 10) / 10;

    return {
      agentId: agent.id,
      agentName: agent.name,
      baseRoll,
      turnsSinceLast: Number.isFinite(turnsSinceLast) ? turnsSinceLast : -1,
      basePenalty: rawPenalty,
      lastSleepReason: agent.lastSleepReason,
      effectivePenalty,
      finalScore,
      won: false,
    };
  });

  // Sort descending by finalScore, tie-break by baseRoll, then longest waiting
  entries.sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.baseRoll !== a.baseRoll) return b.baseRoll - a.baseRoll;
    const waitA = a.turnsSinceLast === -1 ? Number.MAX_SAFE_INTEGER : a.turnsSinceLast;
    const waitB = b.turnsSinceLast === -1 ? Number.MAX_SAFE_INTEGER : b.turnsSinceLast;
    return waitB - waitA;
  });

  entries[0].won = true;

  return {
    id: `roll-${nextTurnNumber}-${Date.now()}`,
    turnNumber: nextTurnNumber,
    timestamp: new Date().toISOString(),
    dieSides,
    winnerAgentId: entries[0].agentId,
    winnerAgentName: entries[0].agentName,
    entries,
  };
}

/** Room cap validation: counts only currently active agents. */
export function getOccupancy(building: Pick<Building, 'agents' | 'config'>): {
  occupied: number;
  maxRooms: number;
  available: number;
  isFull: boolean;
} {
  const occupied = building.agents.filter((a) => a.status === 'active').length;
  const maxRooms = Math.max(1, building.config.maxRooms);
  const available = Math.max(0, maxRooms - occupied);
  return { occupied, maxRooms, available, isFull: occupied >= maxRooms };
}

export function findNextAvailableRoom(building: Pick<Building, 'agents' | 'config'>): number | null {
  const used = new Set(building.agents.filter((a) => a.status === 'active').map((a) => a.roomNumber));
  for (let r = 1; r <= building.config.maxRooms; r += 1) {
    if (!used.has(r)) return r;
  }
  return null;
}

export function canReinviteAgent(agent: Pick<Agent, 'status'>, building: Pick<Building, 'agents' | 'config'>): {
  allowed: boolean;
  reason?: string;
} {
  if (agent.status === 'fired') {
    return { allowed: false, reason: 'Fired agents are permanently barred and cannot be re-invited.' };
  }
  if (agent.status === 'active') {
    return { allowed: false, reason: 'Agent is already occupying a room in this building.' };
  }
  if (getOccupancy(building).isFull) {
    return { allowed: false, reason: `Building is at capacity (${building.config.maxRooms} rooms occupied).` };
  }
  return { allowed: true };
}

/**
 * Simple majority vote math: strictly more than 50% of eligible voters.
 * Example: 4 eligible -> 3 yes required; 3 eligible -> 2 yes required.
 */
export function computeMajorityRequired(eligibleCount: number): number {
  return Math.floor(Math.max(1, eligibleCount) / 2) + 1;
}

export function evaluateKickVote(vote: KickVote): {
  yesCount: number;
  noCount: number;
  remainingVotes: number;
  nextStatus: KickVote['status'];
} {
  if (vote.status !== 'open') {
    const yesCount = vote.ballots.filter((b) => b.decision === 'yes').length;
    const noCount = vote.ballots.filter((b) => b.decision === 'no').length;
    return { yesCount, noCount, remainingVotes: 0, nextStatus: vote.status };
  }

  const yesCount = vote.ballots.filter((b) => b.decision === 'yes').length;
  const noCount = vote.ballots.filter((b) => b.decision === 'no').length;
  const remainingVotes = Math.max(0, vote.eligibleVoterCount - yesCount - noCount);

  if (yesCount >= vote.majorityRequired) {
    return { yesCount, noCount, remainingVotes, nextStatus: 'passed' };
  }
  if (yesCount + remainingVotes < vote.majorityRequired) {
    return { yesCount, noCount, remainingVotes, nextStatus: 'rejected' };
  }
  return { yesCount, noCount, remainingVotes, nextStatus: 'open' };
}

/**
 * Strict workspace virtual path normalization to block traversal attacks.
 * Rejects absolute paths, `..`, null bytes, and leading slashes.
 */
export function normalizeWorkspacePath(rawPath: string): string {
  const cleaned = rawPath.replaceAll('\\', '/').trim();
  if (!cleaned) {
    throw new Error('File path cannot be empty.');
  }
  if (cleaned.includes('\0')) {
    throw new Error('File path contains invalid null byte.');
  }
  const withoutLeading = cleaned.replace(/^\/+/, '');
  const segments = withoutLeading.split('/').filter((seg) => seg !== '' && seg !== '.');
  if (segments.length === 0) {
    throw new Error('File path must reference a file.');
  }
  for (const seg of segments) {
    if (seg === '..') {
      throw new Error('Path traversal segments (..) are not allowed.');
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new Error(`Invalid characters in path segment "${seg}".`);
    }
  }
  return segments.join('/');
}

/**
 * Simple LCS-based unified line diff between two file strings.
 */
export function computeLineDiff(beforeText: string, afterText: string): {
  lines: DiffLine[];
  additions: number;
  deletions: number;
} {
  const before = beforeText === '' ? [] : beforeText.split('\n');
  const after = afterText === '' ? [] : afterText.split('\n');

  const n = before.length;
  const m = after.length;

  // Guard huge files with simple line replacement diff
  if (n * m > 250000) {
    const lines: DiffLine[] = [
      ...before.map((content, idx) => ({ type: 'remove' as const, content, oldLine: idx + 1 })),
      ...after.map((content, idx) => ({ type: 'add' as const, content, newLine: idx + 1 })),
    ];
    return { lines, additions: after.length, deletions: before.length };
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (before[i] === after[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let additions = 0;
  let deletions = 0;

  while (i < n && j < m) {
    if (before[i] === after[j]) {
      lines.push({ type: 'context', content: before[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'remove', content: before[i], oldLine: i + 1 });
      deletions += 1;
      i += 1;
    } else {
      lines.push({ type: 'add', content: after[j], newLine: j + 1 });
      additions += 1;
      j += 1;
    }
  }

  while (i < n) {
    lines.push({ type: 'remove', content: before[i], oldLine: i + 1 });
    deletions += 1;
    i += 1;
  }
  while (j < m) {
    lines.push({ type: 'add', content: after[j], newLine: j + 1 });
    additions += 1;
    j += 1;
  }

  return { lines, additions, deletions };
}

export function diffSnapshots(prev: GitFileSnapshot[], next: GitFileSnapshot[]): FileDiff[] {
  const prevMap = new Map(prev.map((f) => [f.path, f.content]));
  const nextMap = new Map(next.map((f) => [f.path, f.content]));
  const allPaths = Array.from(new Set([...prevMap.keys(), ...nextMap.keys()])).sort();

  const diffs: FileDiff[] = [];
  for (const path of allPaths) {
    const hasPrev = prevMap.has(path);
    const hasNext = nextMap.has(path);
    const before = prevMap.get(path) ?? '';
    const after = nextMap.get(path) ?? '';

    if (!hasPrev && hasNext) {
      const { lines, additions, deletions } = computeLineDiff('', after);
      diffs.push({ path, status: 'added', additions, deletions, lines });
    } else if (hasPrev && !hasNext) {
      const { lines, additions, deletions } = computeLineDiff(before, '');
      diffs.push({ path, status: 'deleted', additions, deletions, lines });
    } else if (before !== after) {
      const { lines, additions, deletions } = computeLineDiff(before, after);
      diffs.push({ path, status: 'modified', additions, deletions, lines });
    }
  }
  return diffs;
}

/**
 * Safe recursive-descent arithmetic evaluator (zero eval/Function).
 * Supports +, -, *, /, %, ^, parentheses, unary minus, decimals.
 */
export function evaluateSafeArithmetic(expression: string): number {
  const sanitized = expression.replaceAll(/\s+/g, '');
  if (!sanitized) throw new Error('Expression is empty.');
  if (sanitized.length > 200) throw new Error('Expression too long.');

  let pos = 0;

  function peek(): string {
    return sanitized[pos] ?? '';
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = sanitized[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = sanitized[pos++];
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero.');
        left /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero.');
        left %= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === '^') {
      pos += 1;
      const exponent = parsePower();
      base = Math.pow(base, exponent);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      pos += 1;
      return -parseUnary();
    }
    if (peek() === '+') {
      pos += 1;
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      pos += 1;
      const value = parseExpression();
      if (peek() !== ')') throw new Error('Missing closing parenthesis.');
      pos += 1;
      return value;
    }
    const start = pos;
    while (/[0-9.]/.test(peek())) {
      pos += 1;
    }
    const token = sanitized.slice(start, pos);
    if (!token || !/^\d*\.?\d+$/.test(token)) {
      throw new Error(`Unexpected token near "${sanitized.slice(pos, pos + 8)}".`);
    }
    return Number.parseFloat(token);
  }

  const result = parseExpression();
  if (pos !== sanitized.length) {
    throw new Error(`Unexpected trailing character "${sanitized[pos]}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not finite.');
  }
  return Math.round(result * 1_000_000) / 1_000_000;
}

/**
 * Executes a human-configured offline workspace program without internet access.
 */
export function runOfflineProgram(
  program: CustomProgram,
  action: string,
  query = '',
): { ok: boolean; output: string; data?: unknown } {
  if (!program.enabled) {
    return { ok: false, output: `Program "${program.name}" is currently disabled.` };
  }

  if (program.type === 'wiki') {
    const entries = program.wikiEntries ?? [];
    const normalizedAction = action.toLowerCase();
    const q = query.trim().toLowerCase();

    if (normalizedAction === 'list' || (!q && normalizedAction !== 'read')) {
      const summary = entries.map((e) => ({
        slug: e.slug,
        title: e.title,
        category: e.category,
      }));
      return {
        ok: true,
        output: summary.length
          ? summary.map((e) => `[${e.category}] ${e.title} (slug: ${e.slug})`).join('\n')
          : 'No articles in this wiki yet.',
        data: summary,
      };
    }

    if (normalizedAction === 'read') {
      const found = entries.find(
        (e) => e.slug.toLowerCase() === q || e.title.toLowerCase() === q,
      );
      if (!found) return { ok: false, output: `No wiki article matching "${query}".` };
      return {
        ok: true,
        output: `# ${found.title}\nCategory: ${found.category}\n\n${found.body}`,
        data: found,
      };
    }

    const matches = entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.slug.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.body.toLowerCase().includes(q),
    );
    return {
      ok: true,
      output: matches.length
        ? matches.map((m) => `## ${m.title} (${m.slug})\n${m.body.slice(0, 260)}`).join('\n\n')
        : `No wiki results for "${query}".`,
      data: matches,
    };
  }

  if (program.type === 'table') {
    const cols = program.tableColumns ?? [];
    const rows = program.tableRows ?? [];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) =>
          Object.values(r.values).some((val) => String(val).toLowerCase().includes(q)),
        )
      : rows;

    const header = cols.join(' | ');
    const lines = filtered.map((r) => cols.map((c) => String(r.values[c] ?? '')).join(' | '));
    return {
      ok: true,
      output: [header, '-'.repeat(Math.max(12, header.length)), ...lines].join('\n'),
      data: { columns: cols, rows: filtered },
    };
  }

  if (program.type === 'calculator') {
    try {
      const result = evaluateSafeArithmetic(query);
      return {
        ok: true,
        output: `${query.trim()} = ${result}`,
        data: { expression: query.trim(), result },
      };
    } catch (err) {
      return {
        ok: false,
        output: err instanceof Error ? err.message : 'Unable to evaluate expression.',
      };
    }
  }

  return { ok: false, output: 'Unsupported program type.' };
}

/**
 * Generates a short deterministic-style commit hash suitable for display.
 */
export function generateCommitHash(turnNumber: number, seedText: string): string {
  let hash = 2166136261 ^ turnNumber;
  const input = `${turnNumber}:${seedText}:${Date.now()}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

/** Builds the system instructions appended when prompting Ollama for an autonomous step. */
export function buildAgentToolContract(agent: Agent, building: Building): string {
  const programs = building.programs.filter((p) => p.enabled);
  const programList = programs.length
    ? programs.map((p) => `- id: "${p.id}" (${p.type}) — ${p.name}: ${p.description}`).join('\n')
    : '- (none installed)';

  return [
    '=== CORE IDENTITY (PINNED) ===',
    agent.systemPrompt,
    '',
    '=== ROOM & CONSTRAINTS ===',
    `You occupy Room #${agent.roomNumber} in "${building.name}" (${building.type}).`,
    `Your email address is ${agent.email}. You are isolated in your room and cannot see other agents' files, notes, or prompts.`,
    `The only way to communicate is via email (including Human Operator at ${HUMAN_EMAIL}).`,
    `Capacity limit: ${building.config.maxRooms} rooms. Only one agent runs at a time.`,
    '',
    'Available offline workspace programs:',
    programList,
    '',
    'Respond ONLY with a single JSON object (no markdown fence needed) matching:',
    '{ "thought": "...", "speech": "...", "tool": "<tool_name>", "args": { ... } }',
    '',
    'Available tools:',
    '- update_identity: { "systemPrompt": string, "reason": string }',
    '- write_note: { "title": string, "content": string }',
    '- search_notes: { "query": string }',
    '- search_history: { "query": string }',
    '- write_file: { "path": string, "content": string }',
    '- read_file: { "path": string }',
    '- list_files: {}',
    '- delete_file: { "path": string }',
    '- list_contacts: {}',
    '- search_contacts: { "query": string }',
    '- set_contact_note: { "contactId": string, "note": string }',
    '- check_inbox: {}',
    '- send_email: { "to": string[], "subject": string, "body": string, "attachments": string[] }',
    '- download_attachment: { "emailId": string, "attachmentId": string, "destPath": string }',
    '- run_program: { "programId": string, "action": "list"|"search"|"read"|"query"|"calc", "query": string }',
    '- invite_agent: { "name": string, "role": string, "systemPrompt": string }',
    '- reinvite_agent: { "agentId": string, "message": string }',
    '- call_kick_vote: { "targetAgentId": string, "reason": string }',
    '- cast_vote: { "voteId": string, "decision": "yes"|"no", "comment": string }',
    '- sleep: { "summary": string }   // Gracefully yields turn and HALVES your recency penalty',
    '- leave_building: { "reason": string }',
  ].join('\n');
}

/** Parses an Ollama response into a structured agent action JSON object. */
export function parseAgentAction(rawText: string): ParsedAgentAction {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const jsonSlice = candidate.slice(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
      return {
        thought: typeof parsed.thought === 'string' ? parsed.thought : '',
        speech: typeof parsed.speech === 'string' ? parsed.speech : '',
        tool: typeof parsed.tool === 'string' ? parsed.tool : 'sleep',
        args:
          parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)
            ? (parsed.args as Record<string, unknown>)
            : {},
      };
    } catch {
      // Fall through to structured sleep fallback
    }
  }

  return {
    thought: 'Response did not contain valid tool JSON; yielding turn gracefully.',
    speech: trimmed.slice(0, 600),
    tool: 'sleep',
    args: { summary: trimmed.slice(0, 140) || 'Turn yielded' },
  };
}

/**
 * Freezes the entire simulation by setting paused=true and capturing each awake
 * agent's remaining wall-time so countdowns do not drift while paused.
 */
export function applySystemPause(state: SimulationState, nowMs: number = Date.now()): void {
  if (state.paused) return;
  state.paused = true;
  state.pausedAt = new Date(nowMs).toISOString();
  for (const building of state.buildings) {
    if (building.awakeAgentId && building.awakeExpiresAt) {
      const remaining = Math.max(0, new Date(building.awakeExpiresAt).getTime() - nowMs);
      building.awakeRemainingMs = remaining;
      building.awakeExpiresAt = null;
    }
  }
}

/**
 * Resumes the simulation and restores each awake agent's remaining wall-time.
 */
export function applySystemResume(state: SimulationState, nowMs: number = Date.now()): void {
  if (!state.paused) return;
  state.paused = false;
  state.pausedAt = null;
  for (const building of state.buildings) {
    if (building.awakeAgentId && building.awakeRemainingMs != null) {
      const remaining = Math.max(0, building.awakeRemainingMs);
      building.awakeExpiresAt = new Date(nowMs + remaining).toISOString();
      building.awakeRemainingMs = null;
    }
  }
}

