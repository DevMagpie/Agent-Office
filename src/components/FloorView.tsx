import { Dices, Eye, Moon, Play, Plus, UserCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  calculateRecencyPenalty,
  getOccupancy,
  trimContextWindow,
} from '../simulation/engine';
import type { Building, OllamaStatus } from '../simulation/types';

interface FloorViewProps {
  building: Building;
  paused: boolean;
  ollamaStatus: OllamaStatus | null;
  busy: boolean;
  onInspectAgent: (agentId: string, masquerade?: boolean) => void;
  onRollTurn: () => void;
  onRunAutonomousTurn: () => void;
  onForceSleep: (reason: 'graceful' | 'timeout') => void;
  onOpenNewAgent: () => void;
}

export function FloorView({
  building,
  paused,
  ollamaStatus,
  busy,
  onInspectAgent,
  onRollTurn,
  onRunAutonomousTurn,
  onForceSleep,
  onOpenNewAgent,
}: FloorViewProps) {
  const occupancy = getOccupancy(building);
  const awakeAgent = building.agents.find(
    (a) => a.id === building.awakeAgentId && a.status === 'active',
  );
  const latestRoll = building.rollHistory[0] ?? null;
  const activeByRoom = new Map(
    building.agents.filter((a) => a.status === 'active').map((a) => [a.roomNumber, a]),
  );

  // Compute remaining wall-time for visual display (freezes cleanly when paused)
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  useEffect(() => {
    if (paused) {
      if (building.awakeRemainingMs != null) {
        setRemainingSec(Math.max(0, Math.ceil(building.awakeRemainingMs / 1000)));
      } else {
        setRemainingSec(null);
      }
      return;
    }
    if (!building.awakeExpiresAt) {
      setRemainingSec(null);
      return;
    }
    const update = () => {
      const ms = new Date(building.awakeExpiresAt!).getTime() - Date.now();
      setRemainingSec(Math.max(0, Math.ceil(ms / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [building.awakeExpiresAt, building.awakeRemainingMs, paused]);

  const rooms = Array.from({ length: building.config.maxRooms }, (_, idx) => idx + 1);
  const leftCount = building.agents.filter((a) => a.status === 'left').length;
  const firedCount = building.agents.filter((a) => a.status === 'fired').length;

  return (
    <div className="space-y-6">
      {/* Intro & Single Dominant Focus Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E6EC] pb-5">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#64748B] mb-1">
            {building.type.charAt(0).toUpperCase() + building.type.slice(1)} · Isolated Rooms · One GPU Turn at a Time
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
            {building.name}
          </h1>
          <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">{building.description}</p>
        </div>
        <button
          type="button"
          onClick={onOpenNewAgent}
          disabled={occupancy.isFull}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F0F2F5] disabled:opacity-50 whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Agent
        </button>
      </div>

      {/* Resource & Capacity Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E6EC] rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC]">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Room Occupancy</div>
          <div className="mt-1 text-2xl font-display font-semibold text-[#0F172A] tabular-nums">
            {occupancy.occupied} / {occupancy.maxRooms}
          </div>
          <div className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {occupancy.available} vacant · {leftCount} left · {firedCount} fired
          </div>
        </div>

        <div className="px-5 py-4 border-l border-[#E2E6EC] lg:border-l-0">
          <div className="text-xs font-medium text-[#64748B]">Turn Counter</div>
          <div className="mt-1 text-2xl font-display font-semibold text-[#0F172A] tabular-nums">
            {building.currentTurn}
            {building.config.maxTotalTurns > 0 ? ` / ${building.config.maxTotalTurns}` : ''}
          </div>
          <div className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            d{building.config.dieSides} roll · {building.config.recencyBasePenalty} base penalty
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Context & Wall-Time</div>
          <div className="mt-1 text-2xl font-display font-semibold text-[#0F172A] tabular-nums">
            {building.config.contextTokenBudget} tok
          </div>
          <div className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {building.config.wallTimeSeconds}s silent timeout cap
          </div>
        </div>

        <div className="px-5 py-4 border-l border-[#E2E6EC] lg:border-l-0">
          <div className="text-xs font-medium text-[#64748B]">Internal Traffic</div>
          <div className="mt-1 text-2xl font-display font-semibold text-[#0F172A] tabular-nums">
            {building.emails.length} emails
          </div>
          <div className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {building.programs.filter((p) => p.enabled).length} offline programs enabled
          </div>
        </div>
      </div>

      {/* Currently Awake Agent Spotlight */}
      <section className="rounded-lg border border-[#E2E6EC] bg-white p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[#64748B]">Active GPU Slot</div>
            {awakeAgent ? (
              <div className="mt-1">
                <h2 className="font-display text-xl font-semibold text-[#0F172A] flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
                  <span>{awakeAgent.name}</span>
                  <span className="text-xs sm:text-sm font-normal text-[#64748B]">
                    Room {awakeAgent.roomNumber} · {awakeAgent.role}
                  </span>
                </h2>
                <p className="mt-1 text-xs text-[#475569] tabular-nums">
                  Wall-time cap: {building.config.wallTimeSeconds}s
                  {paused && remainingSec !== null
                    ? ` · ${remainingSec}s frozen (paused)`
                    : remainingSec !== null && remainingSec > 0
                      ? ` · ${remainingSec}s remaining`
                      : remainingSec === 0
                        ? ' · Timer elapsed'
                        : ''}
                  {' · '}
                  {awakeAgent.files.length} workspace {awakeAgent.files.length === 1 ? 'file' : 'files'} ·{' '}
                  {awakeAgent.commits.length} git {awakeAgent.commits.length === 1 ? 'commit' : 'commits'}
                </p>
              </div>
            ) : (
              <div className="mt-1">
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  No agent currently awake
                </h2>
                <p className="mt-1 text-xs text-[#475569]">
                  Roll the scheduler die to select the next specialist based on d{building.config.dieSides} roll minus recency penalty.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {awakeAgent ? (
              <>
                <button
                  type="button"
                  onClick={() => onInspectAgent(awakeAgent.id, false)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Spy
                </button>
                <button
                  type="button"
                  onClick={() => onInspectAgent(awakeAgent.id, true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap"
                >
                  <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
                  Masquerade
                </button>
                <button
                  type="button"
                  disabled={busy || paused}
                  onClick={onRunAutonomousTurn}
                  title={
                    paused
                      ? 'Resume the system to run autonomous turns'
                      : ollamaStatus?.connected
                        ? 'Run autonomous step with Ollama'
                        : 'Ollama offline — configure in Governance or use Masquerade'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Run Ollama Turn
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onForceSleep('graceful')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs font-medium text-[#15803D] hover:bg-[#F0FDF4] whitespace-nowrap"
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  Graceful Sleep
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onForceSleep('timeout')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs font-medium text-[#B45309] hover:bg-[#FEF3C7] whitespace-nowrap"
                >
                  Force Sleep
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy || paused || occupancy.occupied === 0}
                onClick={onRollTurn}
                title={paused ? 'Resume the system to roll the next turn' : undefined}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
              >
                <Dices className="h-4 w-4" aria-hidden="true" />
                Roll Next Turn
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Split: Architectural Floor Grid + Latest Die Roll Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Room Grid */}
        <section className="xl:col-span-2 rounded-lg border border-[#E2E6EC] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Floor Plan
              </h2>
              <p className="text-xs text-[#64748B]">
                Each occupied room is fully isolated. Click an occupant to inspect or masquerade.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#64748B]">
              {occupancy.occupied}/{occupancy.maxRooms} occupied
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {rooms.map((roomNum) => {
              const occupant = activeByRoom.get(roomNum);
              if (!occupant) {
                return (
                  <div
                    key={roomNum}
                    className="flex flex-col justify-between rounded-md border border-dashed border-[#CBD5E1] bg-[#FAFBFC] p-3 min-h-[104px]"
                  >
                    <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                      Room {String(roomNum).padStart(2, '0')}
                    </span>
                    <span className="text-xs text-[#94A3B8]">Vacant</span>
                  </div>
                );
              }

              const isAwake = occupant.id === building.awakeAgentId;
              const ctx = trimContextWindow(
                occupant.systemPrompt,
                occupant.history,
                building.config.contextTokenBudget,
              );
              const penalty = calculateRecencyPenalty(
                building.currentTurn,
                occupant.lastTurnNumber,
                occupant.lastSleepReason,
                building.config.recencyBasePenalty,
              );

              return (
                <button
                  key={roomNum}
                  type="button"
                  onClick={() => onInspectAgent(occupant.id, false)}
                  className={`text-left flex flex-col justify-between rounded-md border p-3 min-h-[104px] transition-colors ${
                    isAwake
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE]'
                      : 'border-[#E2E6EC] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isAwake ? 'text-[#1D4ED8] font-semibold' : 'text-[#64748B]'
                      }`}
                    >
                      R{String(roomNum).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        isAwake ? 'text-[#1D4ED8]' : 'text-[#64748B]'
                      }`}
                    >
                      {isAwake ? 'Awake' : 'Asleep'}
                    </span>
                  </div>
                  <div className="my-1.5">
                    <div className="text-sm font-semibold text-[#0F172A] truncate">
                      {occupant.name.split(' ')[0]}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">{occupant.role}</div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                    <span>{ctx.utilizationPct}% ctx</span>
                    <span>-{penalty.effectivePenalty}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Latest Die Roll Table */}
        <section className="rounded-lg border border-[#E2E6EC] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Latest Turn Roll
              </h2>
              <p className="text-xs text-[#64748B]">
                Graceful sleep halves recency penalty.
              </p>
            </div>
            {latestRoll && (
              <span className="text-xs font-mono tabular-nums text-[#64748B]">
                Turn {latestRoll.turnNumber}
              </span>
            )}
          </div>

          {latestRoll ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E6EC] text-left text-[#64748B]">
                    <th className="py-2 font-medium">Agent</th>
                    <th className="py-2 text-right font-medium">Roll</th>
                    <th className="py-2 text-right font-medium">Pen</th>
                    <th className="py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F5]">
                  {latestRoll.entries.map((entry) => (
                    <tr
                      key={entry.agentId}
                      className={entry.won ? 'bg-[#EFF6FF]/60 font-medium' : ''}
                    >
                      <td className="py-2.5 pr-2">
                        <div className="text-[#0F172A] truncate max-w-[125px]">
                          {entry.agentName}
                        </div>
                        <div className="text-[11px] font-normal text-[#64748B]">
                          {entry.lastSleepReason === 'graceful'
                            ? 'Graceful (½ pen)'
                            : entry.lastSleepReason === 'timeout'
                              ? 'Forced sleep'
                              : 'First turn'}
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#475569]">
                        {entry.baseRoll}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#B45309]">
                        -{entry.effectivePenalty}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono tabular-nums ${
                          entry.won ? 'text-[#1D4ED8] font-semibold' : 'text-[#0F172A]'
                        }`}
                      >
                        {entry.finalScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#64748B]">
              No turn rolls recorded yet. Click Roll Next Turn to wake the first agent.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
