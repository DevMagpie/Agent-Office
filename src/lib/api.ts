import type {
  BuildingType,
  CustomProgram,
  GitCommit,
  OllamaSettings,
  OllamaStatus,
  SimulationState,
  TurnRollRecord,
} from '../simulation/types';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => requestJson<SimulationState>('/api/state'),
  pauseSystem: () => requestJson<SimulationState>('/api/pause', { method: 'POST' }),
  resumeSystem: () => requestJson<SimulationState>('/api/resume', { method: 'POST' }),
  resetState: () => requestJson<SimulationState>('/api/reset', { method: 'POST' }),

  getOllamaStatus: () => requestJson<OllamaStatus>('/api/ollama/status'),
  updateOllamaSettings: (settings: Partial<OllamaSettings>) =>
    requestJson<{ settings: OllamaSettings; status: OllamaStatus }>('/api/ollama/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),

  selectBuilding: (buildingId: string) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/select`, { method: 'POST' }),

  createBuilding: (payload: {
    name: string;
    type: BuildingType;
    description: string;
    maxRooms: number;
    contextTokenBudget: number;
    wallTimeSeconds: number;
    dieSides: number;
    recencyBasePenalty: number;
    maxTotalTurns: number;
    defaultModel: string;
  }) =>
    requestJson<SimulationState>('/api/buildings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBuilding: (
    buildingId: string,
    payload: {
      name?: string;
      description?: string;
      config?: Partial<SimulationState['buildings'][0]['config']>;
    },
  ) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createAgent: (
    buildingId: string,
    payload: { name: string; role: string; systemPrompt: string; modelOverride?: string },
  ) =>
    requestJson<{ state: SimulationState; agentId: string }>(
      `/api/buildings/${buildingId}/agents`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  updateAgent: (
    buildingId: string,
    agentId: string,
    payload: { name?: string; role?: string; systemPrompt?: string; modelOverride?: string },
  ) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/agents/${agentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  reinviteAgent: (buildingId: string, agentId: string) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/agents/${agentId}/reinvite`, {
      method: 'POST',
    }),

  runAgentAction: (
    buildingId: string,
    agentId: string,
    tool: string,
    args: Record<string, unknown>,
  ) =>
    requestJson<{
      result: { ok: boolean; observation: string; shouldSleep?: boolean; leftBuilding?: boolean; data?: unknown };
      state: SimulationState;
    }>(`/api/buildings/${buildingId}/agents/${agentId}/action`, {
      method: 'POST',
      body: JSON.stringify({ tool, args }),
    }),

  commitAgentWorkspace: (buildingId: string, agentId: string, message?: string) =>
    requestJson<{ commit: GitCommit; state: SimulationState }>(
      `/api/buildings/${buildingId}/agents/${agentId}/commit`,
      { method: 'POST', body: JSON.stringify({ message }) },
    ),

  rollTurn: (buildingId: string) =>
    requestJson<{ record: TurnRollRecord; state: SimulationState }>(
      `/api/buildings/${buildingId}/roll`,
      { method: 'POST' },
    ),

  forceSleep: (buildingId: string, reason: 'graceful' | 'timeout' = 'timeout') =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/force-sleep`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  runAutonomousTurn: (buildingId: string) =>
    requestJson<{
      result: { ok: boolean; sleptReason: string; error?: string; stepsRun: number };
      state: SimulationState;
    }>(`/api/buildings/${buildingId}/run-turn`, { method: 'POST' }),

  sendHumanEmail: (
    buildingId: string,
    payload: {
      toIds: string[];
      subject: string;
      body: string;
      attachments?: Array<{ filename: string; content: string }>;
    },
  ) =>
    requestJson<{ state: SimulationState }>(`/api/buildings/${buildingId}/emails`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createProgram: (buildingId: string, payload: Partial<CustomProgram>) =>
    requestJson<{ state: SimulationState; program: CustomProgram }>(
      `/api/buildings/${buildingId}/programs`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  updateProgram: (buildingId: string, progId: string, payload: Partial<CustomProgram>) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/programs/${progId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProgram: (buildingId: string, progId: string) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/programs/${progId}`, {
      method: 'DELETE',
    }),

  runProgram: (buildingId: string, progId: string, action: string, query: string) =>
    requestJson<{ ok: boolean; output: string; data?: unknown }>(
      `/api/buildings/${buildingId}/programs/${progId}/run`,
      { method: 'POST', body: JSON.stringify({ action, query }) },
    ),

  createVote: (
    buildingId: string,
    payload: { targetAgentId: string; reason: string; initiatedById?: string },
  ) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/votes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  castVote: (
    buildingId: string,
    voteId: string,
    payload: { voterId: string; decision: 'yes' | 'no'; comment?: string },
  ) =>
    requestJson<SimulationState>(`/api/buildings/${buildingId}/votes/${voteId}/cast`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
