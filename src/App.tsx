import { Dices, Menu, Pause, Play, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AgentsView } from './components/AgentsView';
import { FloorView } from './components/FloorView';
import { GovernanceView } from './components/GovernanceView';
import { InspectorView } from './components/InspectorView';
import { MailroomView } from './components/MailroomView';
import { NewAgentModal } from './components/NewAgentModal';
import { NewBuildingModal } from './components/NewBuildingModal';
import { ProgramsView } from './components/ProgramsView';
import { Sidebar, type NavView } from './components/Sidebar';
import { api } from './lib/api';
import { getOccupancy } from './simulation/engine';
import type { OllamaStatus, SimulationState } from './simulation/types';

export default function App() {
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [activeView, setActiveView] = useState<NavView>('floor');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [masquerade, setMasquerade] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newBuildingOpen, setNewBuildingOpen] = useState(false);
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const showNotice = useCallback((kind: 'ok' | 'error', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const refreshState = useCallback(async () => {
    try {
      const next = await api.getState();
      setSimState(next);
      const b = next.buildings.find((x) => x.id === next.activeBuildingId) ?? next.buildings[0];
      if (b && (!selectedAgentId || !b.agents.some((a) => a.id === selectedAgentId))) {
        setSelectedAgentId(b.agents[0]?.id ?? null);
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to load simulation state.');
    }
  }, [selectedAgentId, showNotice]);

  const refreshOllama = useCallback(async () => {
    try {
      const status = await api.getOllamaStatus();
      setOllamaStatus(status);
    } catch {
      setOllamaStatus({
        connected: false,
        baseUrl: 'http://localhost:11434',
        models: [],
        error: 'Unable to probe Ollama endpoint.',
        checkedAt: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    refreshState();
    refreshOllama();
  }, []);

  if (!simState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] text-sm text-[#64748B]">
        Loading Quarters simulation...
      </div>
    );
  }

  const building =
    simState.buildings.find((b) => b.id === simState.activeBuildingId) ?? simState.buildings[0];
  const occupancy = getOccupancy(building);
  const awakeAgent = building.agents.find(
    (a) => a.id === building.awakeAgentId && a.status === 'active',
  );

  const handleInspectAgent = (agentId: string, enableMasquerade = false) => {
    setSelectedAgentId(agentId);
    setMasquerade(enableMasquerade);
    setActiveView('inspector');
  };

  const handleSelectBuilding = async (buildingId: string) => {
    const next = await api.selectBuilding(buildingId);
    setSimState(next);
    const target = next.buildings.find((b) => b.id === buildingId);
    setSelectedAgentId(target?.agents[0]?.id ?? null);
  };

  const handleRollTurn = async () => {
    setBusy(true);
    try {
      const { record, state } = await api.rollTurn(building.id);
      setSimState(state);
      showNotice(
        'ok',
        `Turn ${record.turnNumber}: ${record.winnerAgentName} won the die roll (${record.entries[0].baseRoll} - ${record.entries[0].effectivePenalty} = ${record.entries[0].finalScore}).`,
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to roll next turn.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAutonomousTurn = async () => {
    setBusy(true);
    try {
      const { result, state } = await api.runAutonomousTurn(building.id);
      setSimState(state);
      if (result.ok) {
        showNotice(
          'ok',
          `Autonomous turn completed (${result.stepsRun} step(s), sleep: ${result.sleptReason}). Workspace committed to git.`,
        );
      } else {
        showNotice('error', result.error || 'Ollama turn failed. Check connection in Governance.');
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Ollama turn request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForceSleep = async (reason: 'graceful' | 'timeout') => {
    setBusy(true);
    try {
      const next = await api.forceSleep(building.id, reason);
      setSimState(next);
      showNotice(
        'ok',
        reason === 'graceful'
          ? 'Agent slept gracefully (penalty halved next roll) and git checkpoint committed.'
          : 'Agent forced asleep silently (full penalty applies) and git checkpoint committed.',
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to sleep agent.');
    } finally {
      setBusy(false);
    }
  };

  const isPaused = Boolean(simState.paused);

  const handleTogglePause = async () => {
    setBusy(true);
    try {
      const next = isPaused ? await api.resumeSystem() : await api.pauseSystem();
      setSimState(next);
      showNotice(
        'ok',
        isPaused
          ? 'System resumed. Wall-time timers and turn execution are active again.'
          : 'System paused. Autonomous turns are halted and wall-time timers are frozen.',
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to update pause state.');
    } finally {
      setBusy(false);
    }
  };

  const viewTitle: Record<NavView, string> = {
    floor: 'Floor',
    agents: 'Agents',
    inspector: 'Inspector',
    mailroom: 'Mailroom',
    programs: 'Programs',
    governance: 'Governance',
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      <Sidebar
        buildings={simState.buildings}
        activeBuilding={building}
        activeView={activeView}
        paused={isPaused}
        ollamaStatus={ollamaStatus}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectBuilding={handleSelectBuilding}
        onSelectView={setActiveView}
        onOpenNewBuilding={() => setNewBuildingOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-[#E2E6EC] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-md p-2 text-[#475569] hover:bg-[#F0F2F5]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm font-medium text-[#64748B] truncate whitespace-nowrap">
              <span className="hidden sm:inline text-[#0F172A] font-semibold">{building.name}</span>
              <span className="hidden sm:inline mx-2 text-[#CBD5E1]">/</span>
              <span className="text-[#0F172A] sm:text-[#64748B] font-semibold sm:font-medium">
                {viewTitle[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={handleTogglePause}
              aria-pressed={isPaused}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                isPaused
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]'
                  : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]'
              }`}
            >
              {isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </>
              )}
            </button>
            {awakeAgent ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleForceSleep('graceful')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Yield Turn
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || isPaused || occupancy.occupied === 0}
                onClick={handleRollTurn}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                Roll Next Turn
              </button>
            )}
          </div>
        </header>

        {/* Persistent Global Pause Banner */}
        {isPaused && (
          <div
            role="status"
            className="mx-4 sm:mx-6 mt-4 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <span>
              <strong>System paused.</strong> Autonomous turns are halted and active wall-time timers are frozen. You can still inspect, edit prompts, and manage workspaces.
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={handleTogglePause}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#BBF7D0] bg-white px-3 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#F0FDF4] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Resume System
            </button>
          </div>
        )}

        {/* Inline Action Feedback Banner */}
        {notice && (
          <div
            role="status"
            className={`mx-4 sm:mx-6 mt-4 rounded-md border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
              notice.kind === 'error'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeView === 'floor' && (
            <FloorView
              building={building}
              paused={isPaused}
              ollamaStatus={ollamaStatus}
              busy={busy}
              onInspectAgent={handleInspectAgent}
              onRollTurn={handleRollTurn}
              onRunAutonomousTurn={handleRunAutonomousTurn}
              onForceSleep={handleForceSleep}
              onOpenNewAgent={() => setNewAgentOpen(true)}
            />
          )}

          {activeView === 'agents' && (
            <AgentsView
              building={building}
              onInspectAgent={handleInspectAgent}
              onReinviteAgent={async (agentId) => {
                try {
                  const next = await api.reinviteAgent(building.id, agentId);
                  setSimState(next);
                  showNotice('ok', 'Agent re-invited into a vacant room.');
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Unable to re-invite agent.');
                }
              }}
              onOpenNewAgent={() => setNewAgentOpen(true)}
            />
          )}

          {activeView === 'inspector' && (
            <InspectorView
              building={building}
              selectedAgentId={selectedAgentId}
              masquerade={masquerade}
              onSelectAgent={(id) => setSelectedAgentId(id)}
              onToggleMasquerade={(val) => setMasquerade(val)}
              onUpdateAgentPrompt={async (agentId, systemPrompt) => {
                const next = await api.updateAgent(building.id, agentId, { systemPrompt });
                setSimState(next);
                showNotice('ok', 'Pinned base system prompt saved.');
              }}
              onRunAction={async (agentId, tool, args) => {
                const { result, state } = await api.runAgentAction(building.id, agentId, tool, args);
                setSimState(state);
                showNotice(result.ok ? 'ok' : 'error', result.observation);
                return result;
              }}
              onCommitWorkspace={async (agentId, message) => {
                const { commit, state } = await api.commitAgentWorkspace(
                  building.id,
                  agentId,
                  message,
                );
                setSimState(state);
                showNotice(
                  'ok',
                  `Committed ${commit.hash} (${commit.changedPaths.length} file change(s)).`,
                );
              }}
            />
          )}

          {activeView === 'mailroom' && (
            <MailroomView
              building={building}
              onSendEmail={async (payload) => {
                const { state } = await api.sendHumanEmail(building.id, payload);
                setSimState(state);
                showNotice('ok', 'Operator message delivered.');
              }}
            />
          )}

          {activeView === 'programs' && (
            <ProgramsView
              building={building}
              onCreateProgram={async (payload) => {
                const { state } = await api.createProgram(building.id, payload);
                setSimState(state);
                showNotice('ok', 'Offline program installed.');
              }}
              onUpdateProgram={async (progId, payload) => {
                const state = await api.updateProgram(building.id, progId, payload);
                setSimState(state);
                showNotice('ok', 'Program updated.');
              }}
              onDeleteProgram={async (progId) => {
                const state = await api.deleteProgram(building.id, progId);
                setSimState(state);
                showNotice('ok', 'Program removed.');
              }}
              onRunProgram={(progId, action, query) =>
                api.runProgram(building.id, progId, action, query)
              }
            />
          )}

          {activeView === 'governance' && (
            <GovernanceView
              building={building}
              ollamaSettings={simState.ollama}
              ollamaStatus={ollamaStatus}
              onUpdateBuildingConfig={async (config) => {
                try {
                  const next = await api.updateBuilding(building.id, { config });
                  setSimState(next);
                  showNotice('ok', 'Building resource caps updated.');
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Unable to save caps.');
                }
              }}
              onUpdateOllamaSettings={async (settings) => {
                try {
                  const { settings: saved, status } = await api.updateOllamaSettings(settings);
                  setSimState((prev) => (prev ? { ...prev, ollama: saved } : prev));
                  setOllamaStatus(status);
                  showNotice(
                    status.connected ? 'ok' : 'error',
                    status.connected
                      ? `Connected to Ollama (${status.models.length} models).`
                      : status.error || 'Ollama endpoint unreachable.',
                  );
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Invalid Ollama URL.');
                }
              }}
              onRefreshOllama={refreshOllama}
              onCreateVote={async (targetAgentId, reason) => {
                try {
                  const next = await api.createVote(building.id, { targetAgentId, reason });
                  setSimState(next);
                  showNotice('ok', 'Majority removal vote opened.');
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Unable to open vote.');
                }
              }}
              onCastVote={async (voteId, voterId, decision) => {
                try {
                  const next = await api.castVote(building.id, voteId, { voterId, decision });
                  setSimState(next);
                  showNotice('ok', 'Ballot recorded.');
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Unable to cast vote.');
                }
              }}
              onResetSimulation={async () => {
                const next = await api.resetState();
                setSimState(next);
                setSelectedAgentId(next.buildings[0]?.agents[0]?.id ?? null);
                showNotice('ok', 'Reset simulation back to default demo buildings.');
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <NewBuildingModal
        open={newBuildingOpen}
        defaultModel={simState.ollama.defaultModel}
        onClose={() => setNewBuildingOpen(false)}
        onCreate={async (payload) => {
          const next = await api.createBuilding(payload);
          setSimState(next);
          setSelectedAgentId(null);
          setActiveView('floor');
          showNotice('ok', `Created "${payload.name}".`);
        }}
      />

      <NewAgentModal
        open={newAgentOpen}
        buildingName={building.name}
        availableRooms={occupancy.available}
        maxRooms={occupancy.maxRooms}
        availableModels={ollamaStatus?.models ?? []}
        onClose={() => setNewAgentOpen(false)}
        onCreate={async (payload) => {
          const { state, agentId } = await api.createAgent(building.id, payload);
          setSimState(state);
          setSelectedAgentId(agentId);
          showNotice('ok', `Added ${payload.name} to the building.`);
        }}
      />
    </div>
  );
}
