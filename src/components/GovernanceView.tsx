import { RefreshCw, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { evaluateKickVote } from '../simulation/engine';
import type { Building, OllamaSettings, OllamaStatus } from '../simulation/types';

interface GovernanceViewProps {
  building: Building;
  ollamaSettings: OllamaSettings;
  ollamaStatus: OllamaStatus | null;
  onUpdateBuildingConfig: (config: Partial<Building['config']>) => Promise<void>;
  onUpdateOllamaSettings: (settings: Partial<OllamaSettings>) => Promise<void>;
  onRefreshOllama: () => Promise<void>;
  onCreateVote: (targetAgentId: string, reason: string) => Promise<void>;
  onCastVote: (voteId: string, voterId: string, decision: 'yes' | 'no') => Promise<void>;
  onResetSimulation: () => Promise<void>;
}

export function GovernanceView({
  building,
  ollamaSettings,
  ollamaStatus,
  onUpdateBuildingConfig,
  onUpdateOllamaSettings,
  onRefreshOllama,
  onCreateVote,
  onCastVote,
  onResetSimulation,
}: GovernanceViewProps) {
  const activeAgents = building.agents.filter((a) => a.status === 'active');

  // Building Caps form
  const [maxRooms, setMaxRooms] = useState(building.config.maxRooms);
  const [contextBudget, setContextBudget] = useState(building.config.contextTokenBudget);
  const [wallTime, setWallTime] = useState(building.config.wallTimeSeconds);
  const [dieSides, setDieSides] = useState(building.config.dieSides);
  const [penalty, setPenalty] = useState(building.config.recencyBasePenalty);
  const [maxTurns, setMaxTurns] = useState(building.config.maxTotalTurns);
  const [defaultModel, setDefaultModel] = useState(building.config.defaultModel);

  // Ollama Settings form
  const [ollamaUrl, setOllamaUrl] = useState(ollamaSettings.baseUrl);
  const [ollamaModel, setOllamaModel] = useState(ollamaSettings.defaultModel);
  const [temperature, setTemperature] = useState(ollamaSettings.temperature);
  const [checkingOllama, setCheckingOllama] = useState(false);

  // Vote form
  const [voteTarget, setVoteTarget] = useState(activeAgents[0]?.id ?? '');
  const [voteReason, setVoteReason] = useState('');
  const [voterChoice, setVoterChoice] = useState<Record<string, string>>({});

  useEffect(() => {
    setMaxRooms(building.config.maxRooms);
    setContextBudget(building.config.contextTokenBudget);
    setWallTime(building.config.wallTimeSeconds);
    setDieSides(building.config.dieSides);
    setPenalty(building.config.recencyBasePenalty);
    setMaxTurns(building.config.maxTotalTurns);
    setDefaultModel(building.config.defaultModel);
  }, [building.id, building.config]);

  useEffect(() => {
    setOllamaUrl(ollamaSettings.baseUrl);
    setOllamaModel(ollamaSettings.defaultModel);
    setTemperature(ollamaSettings.temperature);
  }, [ollamaSettings]);

  const handleSaveCaps = async (e: FormEvent) => {
    e.preventDefault();
    await onUpdateBuildingConfig({
      maxRooms,
      contextTokenBudget: contextBudget,
      wallTimeSeconds: wallTime,
      dieSides,
      recencyBasePenalty: penalty,
      maxTotalTurns: maxTurns,
      defaultModel: defaultModel.trim(),
    });
  };

  const handleSaveOllama = async (e: FormEvent) => {
    e.preventDefault();
    setCheckingOllama(true);
    try {
      await onUpdateOllamaSettings({
        baseUrl: ollamaUrl.trim(),
        defaultModel: ollamaModel.trim(),
        temperature,
      });
    } finally {
      setCheckingOllama(false);
    }
  };

  const handleOpenVote = async (e: FormEvent) => {
    e.preventDefault();
    if (!voteTarget || !voteReason.trim()) return;
    await onCreateVote(voteTarget, voteReason.trim());
    setVoteReason('');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2E6EC] pb-5">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
          Governance & Settings
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Manage majority removal votes, turn die-roll logs, building resource caps, and the Ollama server endpoint.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Ollama Server Configuration */}
        <section className="rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Ollama Connection
              </h2>
              <p className="text-xs text-[#64748B]">
                Connect a local or LAN Ollama server to run autonomous agent turns.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setCheckingOllama(true);
                try {
                  await onRefreshOllama();
                } finally {
                  setCheckingOllama(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checkingOllama ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Test Link
            </button>
          </div>

          <div
            className={`rounded-md border px-3.5 py-2.5 text-xs ${
              ollamaStatus?.connected
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
            }`}
          >
            {ollamaStatus === null ? (
              'Checking Ollama endpoint...'
            ) : ollamaStatus.connected ? (
              <span>
                Connected to <strong className="font-mono">{ollamaStatus.baseUrl}</strong>
                {ollamaStatus.version ? ` (v${ollamaStatus.version})` : ''} ·{' '}
                {ollamaStatus.models.length} local model(s) detected.
              </span>
            ) : (
              <span>
                Offline: {ollamaStatus.error || 'Cannot reach Ollama.'} You can still run every simulation mechanic manually using Masquerade mode.
              </span>
            )}
          </div>

          <form onSubmit={handleSaveOllama} className="space-y-3">
            <div>
              <label htmlFor="ollama-url" className="block text-xs font-medium text-[#475569] mb-1">
                Server Base URL
              </label>
              <input
                id="ollama-url"
                type="url"
                value={ollamaUrl}
                onChange={(e) => setOllamaUrl(e.target.value)}
                placeholder="http://localhost:11434"
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ollama-model" className="block text-xs font-medium text-[#475569] mb-1">
                  Default Model
                </label>
                <input
                  id="ollama-model"
                  type="text"
                  list="gov-ollama-models"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
                <datalist id="gov-ollama-models">
                  {(ollamaStatus?.models ?? []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="ollama-temp" className="block text-xs font-medium text-[#475569] mb-1">
                  Temperature
                </label>
                <input
                  id="ollama-temp"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Ollama Settings
            </button>
          </form>
        </section>

        {/* Building Resource Caps */}
        <section className="rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Building Resource Caps
            </h2>
            <p className="text-xs text-[#64748B]">
              Enforce hard limits for {building.name}. Changes apply on the next turn.
            </p>
          </div>

          <form onSubmit={handleSaveCaps} className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="cap-rooms" className="block text-xs font-medium text-[#475569] mb-1">
                  Max Rooms
                </label>
                <input
                  id="cap-rooms"
                  type="number"
                  min={activeAgents.length || 1}
                  max={100}
                  value={maxRooms}
                  onChange={(e) => setMaxRooms(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cap-ctx" className="block text-xs font-medium text-[#475569] mb-1">
                  Context Tokens
                </label>
                <input
                  id="cap-ctx"
                  type="number"
                  min={256}
                  max={32000}
                  step={128}
                  value={contextBudget}
                  onChange={(e) => setContextBudget(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cap-wall" className="block text-xs font-medium text-[#475569] mb-1">
                  Wall-Time (s)
                </label>
                <input
                  id="cap-wall"
                  type="number"
                  min={10}
                  max={600}
                  value={wallTime}
                  onChange={(e) => setWallTime(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cap-die" className="block text-xs font-medium text-[#475569] mb-1">
                  Die Sides
                </label>
                <input
                  id="cap-die"
                  type="number"
                  min={2}
                  max={100}
                  value={dieSides}
                  onChange={(e) => setDieSides(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cap-pen" className="block text-xs font-medium text-[#475569] mb-1">
                  Base Penalty
                </label>
                <input
                  id="cap-pen"
                  type="number"
                  min={0}
                  max={50}
                  value={penalty}
                  onChange={(e) => setPenalty(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cap-turns" className="block text-xs font-medium text-[#475569] mb-1">
                  Max Turns (0=∞)
                </label>
                <input
                  id="cap-turns"
                  type="number"
                  min={0}
                  max={10000}
                  value={maxTurns}
                  onChange={(e) => setMaxTurns(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cap-model" className="block text-xs font-medium text-[#475569] mb-1">
                Building Default Model
              </label>
              <input
                id="cap-model"
                type="text"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save Building Caps
              </button>
              <button
                type="button"
                onClick={onResetSimulation}
                className="text-xs font-medium text-[#B91C1C] hover:underline"
              >
                Reset Demo Data
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Majority Kick / Fire Votes */}
      <section className="rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Majority Removal Votes
          </h2>
          <p className="text-xs text-[#64748B]">
            Removing an agent requires strictly more than 50% yes votes from active agents. Fired agents can never be re-invited.
          </p>
        </div>

        <form onSubmit={handleOpenVote} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            aria-label="Target agent for removal vote"
            value={voteTarget}
            onChange={(e) => setVoteTarget(e.target.value)}
            className="rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            {activeAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} (Room {a.roomNumber})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={voteReason}
            onChange={(e) => setVoteReason(e.target.value)}
            placeholder="Reason for removal motion..."
            aria-label="Reason for removal vote"
            className="md:col-span-2 rounded-md border border-[#E2E6EC] px-3 py-2 text-xs text-[#0F172A]"
            required
          />
          <button
            type="submit"
            disabled={activeAgents.length < 2}
            className="rounded-md bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-50"
          >
            Open Vote
          </button>
        </form>

        {building.votes.length === 0 ? (
          <p className="py-4 text-xs text-[#64748B]">No removal votes initiated yet.</p>
        ) : (
          <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-md">
            {building.votes
              .slice()
              .reverse()
              .map((vote) => {
                const ev = evaluateKickVote(vote);
                const selectedVoter =
                  voterChoice[vote.id] ?? activeAgents[0]?.id ?? '';
                return (
                  <div key={vote.id} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#0F172A]">
                          Remove {vote.targetAgentName}{' '}
                          <span
                            className={`text-xs font-medium ${
                              vote.status === 'passed'
                                ? 'text-[#B91C1C]'
                                : vote.status === 'rejected'
                                  ? 'text-[#64748B]'
                                  : 'text-[#B45309]'
                            }`}
                          >
                            · {vote.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-[#475569]">{vote.reason}</p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#64748B] shrink-0">
                        {ev.yesCount} yes / {ev.noCount} no (need {vote.majorityRequired} of{' '}
                        {vote.eligibleVoterCount})
                      </span>
                    </div>

                    {vote.status === 'open' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          aria-label={`Select voter for ${vote.targetAgentName}`}
                          value={selectedVoter}
                          onChange={(e) =>
                            setVoterChoice((prev) => ({ ...prev, [vote.id]: e.target.value }))
                          }
                          className="rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                        >
                          {activeAgents.map((a) => (
                            <option key={a.id} value={a.id}>
                              Vote as {a.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onCastVote(vote.id, selectedVoter, 'yes')}
                          className="rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
                        >
                          Vote Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => onCastVote(vote.id, selectedVoter, 'no')}
                          className="rounded border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F0F2F5]"
                        >
                          Vote No
                        </button>
                      </div>
                    )}

                    {vote.ballots.length > 0 && (
                      <p className="text-[11px] text-[#64748B]">
                        Ballots:{' '}
                        {vote.ballots.map((b) => `${b.voterName} (${b.decision})`).join(', ')}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* Die Roll History Log */}
      <section className="rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#0F172A]">
          Turn Die-Roll Ledger
        </h2>
        {building.rollHistory.length === 0 ? (
          <p className="text-xs text-[#64748B]">No scheduler rolls yet.</p>
        ) : (
          <div className="divide-y divide-[#F0F2F5]">
            {building.rollHistory.slice(0, 10).map((roll) => (
              <div key={roll.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                    Turn {roll.turnNumber}
                  </span>{' '}
                  · Winner:{' '}
                  <span className="font-semibold text-[#1D4ED8]">{roll.winnerAgentName}</span>
                </div>
                <div className="font-mono tabular-nums text-[#64748B]">
                  {roll.entries
                    .map(
                      (e) =>
                        `${e.agentName.split(' ')[0]}: ${e.baseRoll}-${e.effectivePenalty}=${e.finalScore}`,
                    )
                    .join(' · ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
