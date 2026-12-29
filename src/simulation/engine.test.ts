import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySystemPause,
  applySystemResume,
  calculateRecencyPenalty,
  canReinviteAgent,
  computeLineDiff,
  computeMajorityRequired,
  evaluateKickVote,
  evaluateSafeArithmetic,
  findNextAvailableRoom,
  normalizeWorkspacePath,
  parseAgentAction,
  rollTurnDice,
  runOfflineProgram,
  trimContextWindow,
} from './engine';
import type { CustomProgram, HistoryEntry, KickVote, SimulationState } from './types';

function makeEntry(id: string, text: string, tokens: number): HistoryEntry {
  return {
    id,
    turnNumber: 1,
    timestamp: '2026-12-25T00:00:00.000Z',
    kind: 'thought',
    actor: 'agent',
    summary: id,
    content: text,
    tokens,
  };
}

test('trimContextWindow keeps system prompt pinned and evicts oldest entries FIFO', () => {
  const sys = 'A'.repeat(40); // 10 tokens
  const history = [
    makeEntry('h1', 'old message 1', 30),
    makeEntry('h2', 'old message 2', 30),
    makeEntry('h3', 'recent message 3', 25),
    makeEntry('h4', 'newest message 4', 25),
  ];

  // Budget = 64 => 10 sys + 54 available => fits h4 (25) + h3 (25) = 50, evicts h1 & h2
  const report = trimContextWindow(sys, history, 64);
  assert.equal(report.systemTokens, 10);
  assert.equal(report.historyTokens, 50);
  assert.deepEqual(
    report.inContext.map((e) => e.id),
    ['h3', 'h4'],
  );
  assert.deepEqual(
    report.evicted.map((e) => e.id),
    ['h1', 'h2'],
  );
});

test('calculateRecencyPenalty halves penalty on graceful sleep vs timeout', () => {
  const timeout = calculateRecencyPenalty(10, 10, 'timeout', 10);
  const graceful = calculateRecencyPenalty(10, 10, 'graceful', 10);

  assert.equal(timeout.rawPenalty, 10);
  assert.equal(timeout.effectivePenalty, 10);
  assert.equal(graceful.rawPenalty, 10);
  assert.equal(graceful.effectivePenalty, 5);

  const expired = calculateRecencyPenalty(10, 4, 'timeout', 10);
  assert.equal(expired.effectivePenalty, 0);
});

test('rollTurnDice excludes left/fired agents and honors halved penalty', () => {
  let step = 0;
  const fixedRolls = [0.5, 0.5]; // Both roll 11 on d20
  const result = rollTurnDice(
    {
      currentTurn: 10,
      config: {
        maxRooms: 5,
        contextTokenBudget: 1000,
        wallTimeSeconds: 60,
        dieSides: 20,
        recencyBasePenalty: 10,
        maxTotalTurns: 0,
        defaultModel: 'llama3.2',
      },
      agents: [
        {
          id: 'a-timeout',
          name: 'Timeout Agent',
          status: 'active',
          lastTurnNumber: 10,
          lastSleepReason: 'timeout',
        } as never,
        {
          id: 'a-graceful',
          name: 'Graceful Agent',
          status: 'active',
          lastTurnNumber: 10,
          lastSleepReason: 'graceful',
        } as never,
        {
          id: 'a-fired',
          name: 'Fired Agent',
          status: 'fired',
          lastTurnNumber: 1,
          lastSleepReason: 'none',
        } as never,
        {
          id: 'a-left',
          name: 'Left Agent',
          status: 'left',
          lastTurnNumber: 1,
          lastSleepReason: 'graceful',
        } as never,
      ],
    },
    () => fixedRolls[step++] ?? 0.5,
  );

  assert.ok(result);
  assert.equal(result.entries.length, 2);
  assert.equal(result.winnerAgentId, 'a-graceful');
  assert.equal(result.entries[0].finalScore, 6); // 11 - 5
  assert.equal(result.entries[1].finalScore, 1); // 11 - 10
});

test('room capacity and reinvite rules bar fired agents permanently', () => {
  const building = {
    config: {
      maxRooms: 2,
      contextTokenBudget: 1000,
      wallTimeSeconds: 60,
      dieSides: 20,
      recencyBasePenalty: 10,
      maxTotalTurns: 0,
      defaultModel: 'llama3.2',
    },
    agents: [
      { id: '1', status: 'active' as const, roomNumber: 1 },
      { id: '2', status: 'left' as const, roomNumber: 0 },
      { id: '3', status: 'fired' as const, roomNumber: 0 },
    ] as never,
  };

  assert.equal(findNextAvailableRoom(building), 2);
  assert.equal(canReinviteAgent({ status: 'left' }, building).allowed, true);
  assert.equal(canReinviteAgent({ status: 'fired' }, building).allowed, false);

  const fullBuilding = {
    ...building,
    agents: [
      { id: '1', status: 'active' as const, roomNumber: 1 },
      { id: '4', status: 'active' as const, roomNumber: 2 },
    ] as never,
  };
  assert.equal(findNextAvailableRoom(fullBuilding), null);
  assert.equal(canReinviteAgent({ status: 'left' }, fullBuilding).allowed, false);
});

test('kick vote enforces simple majority threshold', () => {
  assert.equal(computeMajorityRequired(4), 3);
  assert.equal(computeMajorityRequired(3), 2);
  assert.equal(computeMajorityRequired(5), 3);

  const openVote: KickVote = {
    id: 'v1',
    buildingId: 'b1',
    targetAgentId: 'a1',
    targetAgentName: 'Target',
    initiatedById: 'a2',
    initiatedByName: 'Initiator',
    reason: 'Disruptive',
    status: 'open',
    eligibleVoterCount: 3,
    majorityRequired: 2,
    ballots: [
      { voterId: 'a2', voterName: 'A2', decision: 'yes', comment: '', timestamp: '' },
      { voterId: 'a3', voterName: 'A3', decision: 'yes', comment: '', timestamp: '' },
    ],
    createdAt: '',
  };

  assert.equal(evaluateKickVote(openVote).nextStatus, 'passed');

  const rejectedVote: KickVote = {
    ...openVote,
    ballots: [
      { voterId: 'a2', voterName: 'A2', decision: 'no', comment: '', timestamp: '' },
      { voterId: 'a3', voterName: 'A3', decision: 'no', comment: '', timestamp: '' },
    ],
  };
  assert.equal(evaluateKickVote(rejectedVote).nextStatus, 'rejected');
});

test('normalizeWorkspacePath prevents path traversal attacks', () => {
  assert.equal(normalizeWorkspacePath('plans/q1_notes.md'), 'plans/q1_notes.md');
  assert.equal(normalizeWorkspacePath('/drafts/./spec.txt'), 'drafts/spec.txt');
  assert.throws(() => normalizeWorkspacePath('../secret.txt'));
  assert.throws(() => normalizeWorkspacePath('a/../../etc/passwd'));
  assert.throws(() => normalizeWorkspacePath('bad file name!.txt'));
  assert.throws(() => normalizeWorkspacePath('   '));
});

test('computeLineDiff produces accurate additions and deletions', () => {
  const diff = computeLineDiff('line1\nold\nline3', 'line1\nnew\nline3\nline4');
  assert.equal(diff.additions, 2);
  assert.equal(diff.deletions, 1);
  assert.ok(diff.lines.some((l) => l.type === 'remove' && l.content === 'old'));
  assert.ok(diff.lines.some((l) => l.type === 'add' && l.content === 'new'));
  assert.ok(diff.lines.some((l) => l.type === 'add' && l.content === 'line4'));
});

test('safe offline program execution supports wiki, table, and arithmetic without eval', () => {
  assert.equal(evaluateSafeArithmetic('250 * 18.10 + 2100'), 6625);
  assert.equal(evaluateSafeArithmetic('(10 + 2) * 3 - 4 / 2'), 34);
  assert.throws(() => evaluateSafeArithmetic('10 / 0'));
  assert.throws(() => evaluateSafeArithmetic('process.exit(1)'));

  const wiki: CustomProgram = {
    id: 'w1',
    buildingId: 'b1',
    name: 'Wiki',
    description: 'Internal wiki',
    type: 'wiki',
    enabled: true,
    createdAt: '',
    updatedAt: '',
    wikiEntries: [
      {
        id: 'e1',
        slug: 'policy',
        title: 'Thermal Policy',
        category: 'QA',
        body: 'Soak at 65 C for 48 hours.',
        updatedAt: '',
      },
    ],
  };

  const res = runOfflineProgram(wiki, 'search', '65 C');
  assert.equal(res.ok, true);
  assert.match(res.output, /Thermal Policy/);
});

test('parseAgentAction parses fenced JSON and falls back cleanly on plain text', () => {
  const action = parseAgentAction(
    '```json\n{"thought":"Check mail","speech":"Checking","tool":"check_inbox","args":{}}\n```',
  );
  assert.equal(action.tool, 'check_inbox');
  assert.equal(action.thought, 'Check mail');

  const fallback = parseAgentAction('Just thinking aloud with no JSON');
  assert.equal(fallback.tool, 'sleep');
  assert.match(fallback.speech, /Just thinking aloud/);
});

test('applySystemPause and applySystemResume freeze and restore wall-time without drift', () => {
  const startMs = Date.parse('2026-12-27T10:00:00.000Z');
  const expiresIso = new Date(startMs + 60_000).toISOString();
  const state: SimulationState = {
    activeBuildingId: 'b1',
    paused: false,
    pausedAt: null,
    updatedAt: new Date(startMs).toISOString(),
    ollama: { baseUrl: 'http://localhost:11434', defaultModel: 'llama3.2', temperature: 0.7, timeoutSeconds: 60 },
    buildings: [
      {
        id: 'b1',
        name: 'Office',
        type: 'office',
        description: '',
        createdAt: '',
        config: {
          maxRooms: 5,
          contextTokenBudget: 1000,
          wallTimeSeconds: 60,
          dieSides: 20,
          recencyBasePenalty: 10,
          maxTotalTurns: 0,
          defaultModel: 'llama3.2',
        },
        currentTurn: 1,
        awakeAgentId: 'a1',
        awakeStartedAt: new Date(startMs).toISOString(),
        awakeExpiresAt: expiresIso,
        agents: [],
        emails: [],
        votes: [],
        programs: [],
        rollHistory: [],
      },
    ],
  };

  // Pause 15 seconds into the turn -> 45 seconds remain
  const pauseMs = startMs + 15_000;
  applySystemPause(state, pauseMs);
  assert.equal(state.paused, true);
  assert.equal(state.buildings[0].awakeExpiresAt, null);
  assert.equal(state.buildings[0].awakeRemainingMs, 45_000);

  // Calling pause again is idempotent
  applySystemPause(state, pauseMs + 20_000);
  assert.equal(state.buildings[0].awakeRemainingMs, 45_000);

  // Resume 10 minutes later -> still gets full 45 seconds from resume time
  const resumeMs = pauseMs + 600_000;
  applySystemResume(state, resumeMs);
  assert.equal(state.paused, false);
  assert.equal(state.pausedAt, null);
  assert.equal(state.buildings[0].awakeRemainingMs, null);
  assert.equal(
    Date.parse(state.buildings[0].awakeExpiresAt!),
    resumeMs + 45_000,
  );
});

