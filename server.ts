import express from 'express';
import path from 'node:path';
import {
  applySystemPause,
  applySystemResume,
  canReinviteAgent,
  computeMajorityRequired,
  evaluateKickVote,
  findNextAvailableRoom,
  getOccupancy,
  HUMAN_EMAIL,
  HUMAN_ID,
  HUMAN_NAME,
  normalizeWorkspacePath,
  rollTurnDice,
  runOfflineProgram,
} from './src/simulation/engine';
import type {
  Agent,
  Building,
  BuildingType,
  CustomProgram,
  EmailAttachment,
  EmailMessage,
  KickVote,
  ProgramType,
} from './src/simulation/types';
import {
  appendHistory,
  executeAgentTool,
  makeEmailSlug,
  runAutonomousOllamaTurn,
} from './server/actions';
import { probeOllama, validateOllamaBaseUrl } from './server/ollama';
import { commitAgentWorkspace, loadState, resetStateToSeed, saveState } from './server/store';

const app = express();
app.use(express.json({ limit: '2mb' }));

let state = loadState();
let turnInFlight = false;
let activeTurnAbortController: AbortController | null = null;

function findBuilding(id: string): Building | undefined {
  return state.buildings.find((b) => b.id === id);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// --- State, Pause/Resume & Reset ---
app.get('/api/state', (_req, res) => {
  res.json(state);
});

app.post('/api/pause', (_req, res) => {
  applySystemPause(state);
  if (activeTurnAbortController) {
    activeTurnAbortController.abort();
  }
  saveState(state);
  res.json(state);
});

app.post('/api/resume', (_req, res) => {
  applySystemResume(state);
  saveState(state);
  res.json(state);
});

app.post('/api/reset', (_req, res) => {
  if (activeTurnAbortController) {
    activeTurnAbortController.abort();
  }
  state = resetStateToSeed();
  res.json(state);
});

// --- Ollama Connection ---
app.get('/api/ollama/status', async (_req, res) => {
  const status = await probeOllama(state.ollama);
  res.json(status);
});

app.patch('/api/ollama/settings', async (req, res) => {
  try {
    const body = req.body as Partial<typeof state.ollama>;
    if (body.baseUrl !== undefined) {
      const validated = validateOllamaBaseUrl(String(body.baseUrl));
      state.ollama.baseUrl = validated.origin;
    }
    if (body.defaultModel !== undefined) {
      state.ollama.defaultModel = String(body.defaultModel).trim();
    }
    if (body.temperature !== undefined) {
      const temp = Number(body.temperature);
      if (Number.isFinite(temp) && temp >= 0 && temp <= 2) {
        state.ollama.temperature = temp;
      }
    }
    if (body.timeoutSeconds !== undefined) {
      const timeout = Math.round(Number(body.timeoutSeconds));
      if (Number.isFinite(timeout) && timeout >= 5 && timeout <= 300) {
        state.ollama.timeoutSeconds = timeout;
      }
    }
    saveState(state);
    const status = await probeOllama(state.ollama);
    res.json({ settings: state.ollama, status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Ollama settings.' });
  }
});

// --- Buildings ---
app.post('/api/buildings/:id/select', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  state.activeBuildingId = building.id;
  saveState(state);
  res.json(state);
});

app.post('/api/buildings', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const name = String(body.name ?? '').trim();
  const rawType = String(body.type ?? 'office');
  const type: BuildingType =
    rawType === 'business' || rawType === 'apartment' ? rawType : 'office';
  const description = String(body.description ?? '').trim();

  if (!name) {
    res.status(400).json({ error: 'Building name is required.' });
    return;
  }

  const maxRooms = Math.max(1, Math.min(100, Number(body.maxRooms) || 25));
  const contextTokenBudget = Math.max(256, Math.min(32000, Number(body.contextTokenBudget) || 1200));
  const wallTimeSeconds = Math.max(10, Math.min(600, Number(body.wallTimeSeconds) || 90));
  const dieSides = Math.max(2, Math.min(100, Number(body.dieSides) || 20));
  const recencyBasePenalty = Math.max(0, Math.min(50, Number(body.recencyBasePenalty) || 10));
  const maxTotalTurns = Math.max(0, Math.min(10000, Number(body.maxTotalTurns) || 0));

  const building: Building = {
    id: makeId('bldg'),
    name,
    type,
    description: description || `Autonomous ${type} simulation with isolated agent workspaces.`,
    createdAt: new Date().toISOString(),
    config: {
      maxRooms,
      contextTokenBudget,
      wallTimeSeconds,
      dieSides,
      recencyBasePenalty,
      maxTotalTurns,
      defaultModel: String(body.defaultModel ?? state.ollama.defaultModel).trim() || state.ollama.defaultModel,
    },
    currentTurn: 0,
    awakeAgentId: null,
    awakeStartedAt: null,
    awakeExpiresAt: null,
    agents: [],
    emails: [],
    votes: [],
    programs: [
      {
        id: makeId('prog'),
        buildingId: '',
        name: 'Building Wiki',
        description: 'Offline reference manual for residents and staff.',
        type: 'wiki',
        enabled: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        wikiEntries: [],
      },
    ],
    rollHistory: [],
  };
  building.programs[0].buildingId = building.id;

  state.buildings.push(building);
  state.activeBuildingId = building.id;
  saveState(state);
  res.status(201).json(state);
});

app.patch('/api/buildings/:id', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  if (typeof body.name === 'string' && body.name.trim()) building.name = body.name.trim();
  if (typeof body.description === 'string') building.description = body.description.trim();

  if (body.config && typeof body.config === 'object') {
    const cfg = body.config as Record<string, unknown>;
    if (cfg.maxRooms !== undefined) {
      const nextMax = Math.max(1, Math.min(100, Number(cfg.maxRooms) || building.config.maxRooms));
      const activeCount = building.agents.filter((a) => a.status === 'active').length;
      if (nextMax < activeCount) {
        res.status(400).json({ error: `Cannot reduce max rooms below active occupancy (${activeCount}).` });
        return;
      }
      building.config.maxRooms = nextMax;
    }
    if (cfg.contextTokenBudget !== undefined) {
      building.config.contextTokenBudget = Math.max(256, Math.min(32000, Number(cfg.contextTokenBudget) || 1200));
    }
    if (cfg.wallTimeSeconds !== undefined) {
      building.config.wallTimeSeconds = Math.max(10, Math.min(600, Number(cfg.wallTimeSeconds) || 90));
    }
    if (cfg.dieSides !== undefined) {
      building.config.dieSides = Math.max(2, Math.min(100, Number(cfg.dieSides) || 20));
    }
    if (cfg.recencyBasePenalty !== undefined) {
      building.config.recencyBasePenalty = Math.max(0, Math.min(50, Number(cfg.recencyBasePenalty) || 10));
    }
    if (cfg.maxTotalTurns !== undefined) {
      building.config.maxTotalTurns = Math.max(0, Math.min(10000, Number(cfg.maxTotalTurns) || 0));
    }
    if (typeof cfg.defaultModel === 'string') {
      building.config.defaultModel = cfg.defaultModel.trim();
    }
  }
  saveState(state);
  res.json(state);
});

// --- Agents ---
app.post('/api/buildings/:id/agents', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const occ = getOccupancy(building);
  if (occ.isFull) {
    res.status(400).json({ error: `Building is at capacity (${occ.occupied}/${occ.maxRooms} rooms).` });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const name = String(body.name ?? '').trim();
  const role = String(body.role ?? '').trim() || 'Resident';
  const systemPrompt = String(body.systemPrompt ?? '').trim();
  const modelOverride = typeof body.modelOverride === 'string' ? body.modelOverride.trim() : undefined;

  if (!name) {
    res.status(400).json({ error: 'Agent name is required.' });
    return;
  }
  if (!systemPrompt) {
    res.status(400).json({ error: 'Base system prompt is required.' });
    return;
  }

  const roomNumber = findNextAvailableRoom(building)!;
  const agent: Agent = {
    id: makeId('agent'),
    buildingId: building.id,
    name,
    role,
    email: makeEmailSlug(name, building.name),
    roomNumber,
    status: 'active',
    systemPrompt,
    modelOverride: modelOverride || undefined,
    createdBy: HUMAN_NAME,
    createdAt: new Date().toISOString(),
    lastTurnNumber: 0,
    lastSleepReason: 'none',
    totalTurns: 0,
    history: [
      {
        id: makeId('h'),
        turnNumber: building.currentTurn,
        timestamp: new Date().toISOString(),
        kind: 'system',
        actor: 'system',
        summary: `Assigned Room #${roomNumber}`,
        content: `${name} was added by ${HUMAN_NAME} to Room #${roomNumber}.`,
        tokens: 16,
      },
    ],
    notes: [],
    contactNotes: [],
    files: [],
    commits: [],
    pendingFileChanges: false,
  };

  building.agents.push(agent);
  saveState(state);
  res.status(201).json({ state, agentId: agent.id });
});

app.patch('/api/buildings/:id/agents/:agentId', (req, res) => {
  const building = findBuilding(req.params.id);
  const agent = building?.agents.find((a) => a.id === req.params.agentId);
  if (!building || !agent) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  if (typeof body.name === 'string' && body.name.trim()) agent.name = body.name.trim();
  if (typeof body.role === 'string' && body.role.trim()) agent.role = body.role.trim();
  if (typeof body.modelOverride === 'string') {
    agent.modelOverride = body.modelOverride.trim() || undefined;
  }
  if (typeof body.systemPrompt === 'string' && body.systemPrompt.trim()) {
    agent.systemPrompt = body.systemPrompt.trim();
    appendHistory(
      agent,
      Math.max(1, building.currentTurn),
      'identity_change',
      'human_masquerade',
      'Base system prompt updated by Human Operator',
      `Updated pinned core identity (${agent.systemPrompt.length} chars).`,
    );
  }

  saveState(state);
  res.json(state);
});

app.post('/api/buildings/:id/agents/:agentId/reinvite', (req, res) => {
  const building = findBuilding(req.params.id);
  const agent = building?.agents.find((a) => a.id === req.params.agentId);
  if (!building || !agent) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }
  const check = canReinviteAgent(agent, building);
  if (!check.allowed) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const roomNumber = findNextAvailableRoom(building)!;
  agent.status = 'active';
  agent.roomNumber = roomNumber;
  agent.leftReason = undefined;
  appendHistory(
    agent,
    Math.max(1, building.currentTurn),
    'system',
    'system',
    `Re-invited to Room #${roomNumber}`,
    `${HUMAN_NAME} re-invited ${agent.name} into Room #${roomNumber}.`,
  );
  saveState(state);
  res.json(state);
});

// --- Agent Action (Masquerade) & Git Commit ---
app.post('/api/buildings/:id/agents/:agentId/action', async (req, res) => {
  const building = findBuilding(req.params.id);
  const agent = building?.agents.find((a) => a.id === req.params.agentId);
  if (!building || !agent) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }

  const { tool, args } = req.body as { tool?: string; args?: Record<string, unknown> };
  if (!tool) {
    res.status(400).json({ error: 'Tool name is required.' });
    return;
  }

  const result = await executeAgentTool(
    building,
    agent,
    tool,
    args ?? {},
    'human_masquerade',
  );
  saveState(state);
  res.json({ result, state });
});

app.post('/api/buildings/:id/agents/:agentId/commit', async (req, res) => {
  const building = findBuilding(req.params.id);
  const agent = building?.agents.find((a) => a.id === req.params.agentId);
  if (!building || !agent) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }

  const message =
    String((req.body as { message?: string }).message ?? '').trim() ||
    `End of turn ${building.currentTurn}: ${agent.name} workspace checkpoint`;
  const commit = await commitAgentWorkspace(building, agent, message);
  saveState(state);
  res.json({ commit, state });
});

// --- Turn Scheduler & GPU Execution ---
app.post('/api/buildings/:id/roll', (req, res) => {
  if (state.paused) {
    res.status(409).json({ error: 'System is paused. Resume the system to roll the next turn.' });
    return;
  }
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  if (building.config.maxTotalTurns > 0 && building.currentTurn >= building.config.maxTotalTurns) {
    res.status(400).json({ error: `Building reached its maximum turn limit (${building.config.maxTotalTurns}).` });
    return;
  }
  if (building.awakeAgentId) {
    const awake = building.agents.find((a) => a.id === building.awakeAgentId && a.status === 'active');
    if (awake) {
      res.status(400).json({
        error: `${awake.name} is currently awake. Only one agent may run at a time—sleep or force sleep first.`,
      });
      return;
    }
  }

  const record = rollTurnDice(building);
  if (!record) {
    res.status(400).json({ error: 'No active agents available in this building.' });
    return;
  }

  const winner = building.agents.find((a) => a.id === record.winnerAgentId)!;
  building.currentTurn = record.turnNumber;
  building.awakeAgentId = winner.id;
  building.awakeStartedAt = new Date().toISOString();
  building.awakeExpiresAt = new Date(
    Date.now() + building.config.wallTimeSeconds * 1000,
  ).toISOString();
  winner.totalTurns += 1;
  winner.lastTurnNumber = building.currentTurn;
  winner.lastTurnAt = building.awakeStartedAt;

  building.rollHistory.unshift(record);
  if (building.rollHistory.length > 50) building.rollHistory.length = 50;

  appendHistory(
    winner,
    building.currentTurn,
    'system',
    'system',
    `Woke up (Turn ${building.currentTurn})`,
    `Won die roll (${record.entries[0].baseRoll} - ${record.entries[0].effectivePenalty} penalty = ${record.entries[0].finalScore}).`,
  );

  saveState(state);
  res.json({ record, state });
});

app.post('/api/buildings/:id/force-sleep', async (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const awake = building.agents.find((a) => a.id === building.awakeAgentId);
  if (!awake) {
    res.status(400).json({ error: 'No agent is currently awake.' });
    return;
  }

  const reason = (req.body as { reason?: string }).reason === 'graceful' ? 'graceful' : 'timeout';
  awake.lastSleepReason = reason;
  awake.lastTurnNumber = building.currentTurn;
  awake.lastTurnAt = new Date().toISOString();
  building.awakeAgentId = null;
  building.awakeStartedAt = null;
  building.awakeExpiresAt = null;
  building.awakeRemainingMs = null;

  appendHistory(
    awake,
    Math.max(1, building.currentTurn),
    'system',
    'system',
    reason === 'graceful' ? 'Turn ended gracefully' : 'Forced asleep (wall-time preemption)',
    reason === 'graceful'
      ? 'Agent yielded turn cleanly (penalty halved for next roll).'
      : 'Agent was put to sleep without warning. Full recency penalty applies.',
  );

  await commitAgentWorkspace(
    building,
    awake,
    `End of turn ${building.currentTurn}: ${awake.name} ${reason === 'graceful' ? 'slept gracefully' : 'forced asleep'}`,
  );
  saveState(state);
  res.json(state);
});

app.post('/api/buildings/:id/run-turn', async (req, res) => {
  if (state.paused) {
    res.status(409).json({ error: 'System is paused. Resume the system to run an Ollama turn.' });
    return;
  }
  if (turnInFlight) {
    res.status(409).json({ error: 'A GPU turn is already executing.' });
    return;
  }
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }

  turnInFlight = true;
  const pauseController = new AbortController();
  activeTurnAbortController = pauseController;
  try {
    let awake = building.agents.find((a) => a.id === building.awakeAgentId && a.status === 'active');
    if (!awake) {
      const record = rollTurnDice(building);
      if (!record) {
        res.status(400).json({ error: 'No active agents available.' });
        return;
      }
      awake = building.agents.find((a) => a.id === record.winnerAgentId)!;
      building.currentTurn = record.turnNumber;
      building.awakeAgentId = awake.id;
      building.awakeStartedAt = new Date().toISOString();
      building.awakeExpiresAt = new Date(
        Date.now() + building.config.wallTimeSeconds * 1000,
      ).toISOString();
      building.awakeRemainingMs = null;
      awake.totalTurns += 1;
      building.rollHistory.unshift(record);
    }

    const result = await runAutonomousOllamaTurn(state, building, awake, pauseController.signal);
    saveState(state);
    res.json({ result, state });
  } finally {
    activeTurnAbortController = null;
    turnInFlight = false;
  }
});

// --- Human Operator Email ---
app.post('/api/buildings/:id/emails', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const body = req.body as {
    toIds?: string[];
    subject?: string;
    body?: string;
    attachments?: Array<{ filename: string; content: string }>;
  };

  const toIds = Array.isArray(body.toIds) ? body.toIds.filter(Boolean) : [];
  const subject = String(body.subject ?? '').trim();
  const text = String(body.body ?? '').trim();

  if (toIds.length === 0) {
    res.status(400).json({ error: 'Select at least one recipient.' });
    return;
  }
  if (!subject || !text) {
    res.status(400).json({ error: 'Subject and message body are required.' });
    return;
  }

  const resolvedRecipients = toIds
    .map((id) => building.agents.find((a) => a.id === id))
    .filter((a): a is Agent => Boolean(a));
  if (resolvedRecipients.length === 0) {
    res.status(400).json({ error: 'No valid recipient agents found.' });
    return;
  }

  const attachments: EmailAttachment[] = [];
  for (const att of body.attachments ?? []) {
    const filename = normalizeWorkspacePath(String(att.filename ?? 'note.txt'));
    const content = String(att.content ?? '');
    attachments.push({
      id: makeId('att'),
      filename: filename.split('/').pop() || filename,
      sourcePath: filename,
      content,
      sizeBytes: Buffer.byteLength(content, 'utf8'),
    });
  }

  const message: EmailMessage = {
    id: makeId('mail'),
    buildingId: building.id,
    fromId: HUMAN_ID,
    fromName: HUMAN_NAME,
    fromEmail: HUMAN_EMAIL,
    toIds: resolvedRecipients.map((a) => a.id),
    toEmails: resolvedRecipients.map((a) => a.email),
    subject,
    body: text,
    attachments,
    timestamp: new Date().toISOString(),
    readBy: [HUMAN_ID],
    downloadedBy: {},
  };
  building.emails.push(message);

  for (const rec of resolvedRecipients) {
    appendHistory(
      rec,
      Math.max(1, building.currentTurn),
      'email_in',
      'system',
      `Email from ${HUMAN_NAME}: ${subject}`,
      text,
    );
  }

  saveState(state);
  res.status(201).json({ state, message });
});

// --- Custom Offline Programs ---
app.post('/api/buildings/:id/programs', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const body = req.body as Partial<CustomProgram>;
  const name = String(body.name ?? '').trim();
  const type: ProgramType =
    body.type === 'table' || body.type === 'calculator' ? body.type : 'wiki';
  if (!name) {
    res.status(400).json({ error: 'Program name is required.' });
    return;
  }

  const now = new Date().toISOString();
  const program: CustomProgram = {
    id: makeId('prog'),
    buildingId: building.id,
    name,
    description: String(body.description ?? '').trim() || `Offline ${type} tool`,
    type,
    enabled: body.enabled ?? true,
    createdAt: now,
    updatedAt: now,
    wikiEntries: type === 'wiki' ? body.wikiEntries ?? [] : undefined,
    tableColumns: type === 'table' ? body.tableColumns ?? ['Key', 'Value'] : undefined,
    tableRows: type === 'table' ? body.tableRows ?? [] : undefined,
    calculatorPresets: type === 'calculator' ? body.calculatorPresets ?? [] : undefined,
  };
  building.programs.push(program);
  saveState(state);
  res.status(201).json({ state, program });
});

app.patch('/api/buildings/:id/programs/:progId', (req, res) => {
  const building = findBuilding(req.params.id);
  const program = building?.programs.find((p) => p.id === req.params.progId);
  if (!building || !program) {
    res.status(404).json({ error: 'Program not found.' });
    return;
  }
  const body = req.body as Partial<CustomProgram>;
  if (typeof body.name === 'string' && body.name.trim()) program.name = body.name.trim();
  if (typeof body.description === 'string') program.description = body.description.trim();
  if (typeof body.enabled === 'boolean') program.enabled = body.enabled;
  if (Array.isArray(body.wikiEntries)) program.wikiEntries = body.wikiEntries;
  if (Array.isArray(body.tableColumns)) program.tableColumns = body.tableColumns;
  if (Array.isArray(body.tableRows)) program.tableRows = body.tableRows;
  if (Array.isArray(body.calculatorPresets)) program.calculatorPresets = body.calculatorPresets;
  program.updatedAt = new Date().toISOString();
  saveState(state);
  res.json(state);
});

app.delete('/api/buildings/:id/programs/:progId', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  building.programs = building.programs.filter((p) => p.id !== req.params.progId);
  saveState(state);
  res.json(state);
});

app.post('/api/buildings/:id/programs/:progId/run', (req, res) => {
  const building = findBuilding(req.params.id);
  const program = building?.programs.find((p) => p.id === req.params.progId);
  if (!building || !program) {
    res.status(404).json({ error: 'Program not found.' });
    return;
  }
  const { action, query } = req.body as { action?: string; query?: string };
  const result = runOfflineProgram(program, action || 'list', query || '');
  res.json(result);
});

// --- Kick / Fire Votes ---
app.post('/api/buildings/:id/votes', (req, res) => {
  const building = findBuilding(req.params.id);
  if (!building) {
    res.status(404).json({ error: 'Building not found.' });
    return;
  }
  const { targetAgentId, reason, initiatedById } = req.body as {
    targetAgentId?: string;
    reason?: string;
    initiatedById?: string;
  };
  const target = building.agents.find((a) => a.id === targetAgentId && a.status === 'active');
  if (!target) {
    res.status(404).json({ error: 'Active target agent not found.' });
    return;
  }
  if (!reason?.trim()) {
    res.status(400).json({ error: 'A reason is required to initiate a removal vote.' });
    return;
  }
  const existing = building.votes.find((v) => v.targetAgentId === target.id && v.status === 'open');
  if (existing) {
    res.status(400).json({ error: `A removal vote for ${target.name} is already open.` });
    return;
  }

  const initiator =
    initiatedById && initiatedById !== HUMAN_ID
      ? building.agents.find((a) => a.id === initiatedById)
      : null;

  const eligibleVoterCount = building.agents.filter((a) => a.status === 'active').length;
  const vote: KickVote = {
    id: makeId('vote'),
    buildingId: building.id,
    targetAgentId: target.id,
    targetAgentName: target.name,
    initiatedById: initiator ? initiator.id : HUMAN_ID,
    initiatedByName: initiator ? initiator.name : HUMAN_NAME,
    reason: reason.trim(),
    status: 'open',
    eligibleVoterCount,
    majorityRequired: computeMajorityRequired(eligibleVoterCount),
    ballots: initiator
      ? [
          {
            voterId: initiator.id,
            voterName: initiator.name,
            decision: 'yes',
            comment: reason.trim(),
            timestamp: new Date().toISOString(),
          },
        ]
      : [],
    createdAt: new Date().toISOString(),
  };

  building.votes.push(vote);
  saveState(state);
  res.status(201).json(state);
});

app.post('/api/buildings/:id/votes/:voteId/cast', (req, res) => {
  const building = findBuilding(req.params.id);
  const vote = building?.votes.find((v) => v.id === req.params.voteId && v.status === 'open');
  if (!building || !vote) {
    res.status(404).json({ error: 'Open vote not found.' });
    return;
  }
  const { voterId, decision, comment } = req.body as {
    voterId?: string;
    decision?: 'yes' | 'no';
    comment?: string;
  };
  const voter = building.agents.find((a) => a.id === voterId && a.status === 'active');
  if (!voter) {
    res.status(400).json({ error: 'Select an active agent to cast this ballot.' });
    return;
  }
  if (decision !== 'yes' && decision !== 'no') {
    res.status(400).json({ error: 'Decision must be yes or no.' });
    return;
  }

  const existing = vote.ballots.find((b) => b.voterId === voter.id);
  if (existing) {
    existing.decision = decision;
    existing.comment = String(comment ?? '').trim();
    existing.timestamp = new Date().toISOString();
  } else {
    vote.ballots.push({
      voterId: voter.id,
      voterName: voter.name,
      decision,
      comment: String(comment ?? '').trim(),
      timestamp: new Date().toISOString(),
    });
  }

  const evaluated = evaluateKickVote(vote);
  vote.status = evaluated.nextStatus;
  if (vote.status === 'passed') {
    vote.resolvedAt = new Date().toISOString();
    const target = building.agents.find((a) => a.id === vote.targetAgentId);
    if (target) {
      target.status = 'fired';
      target.roomNumber = 0;
      target.firedReason = vote.reason;
      if (building.awakeAgentId === target.id) {
        building.awakeAgentId = null;
        building.awakeStartedAt = null;
        building.awakeExpiresAt = null;
      }
      appendHistory(
        target,
        Math.max(1, building.currentTurn),
        'system',
        'system',
        'Removed by majority vote',
        `Permanently fired from ${building.name} by majority vote (${evaluated.yesCount}/${vote.eligibleVoterCount}). Cannot be re-invited.`,
      );
    }
  } else if (vote.status === 'rejected') {
    vote.resolvedAt = new Date().toISOString();
  }

  saveState(state);
  res.json(state);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Quarters server running on http://localhost:${port}`);
  });
}

startServer();
