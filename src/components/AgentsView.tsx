import { Eye, Plus, RotateCcw, Search, UserCog } from 'lucide-react';
import { useState } from 'react';
import {
  calculateRecencyPenalty,
  canReinviteAgent,
  getOccupancy,
  trimContextWindow,
} from '../simulation/engine';
import type { AgentStatus, Building } from '../simulation/types';

interface AgentsViewProps {
  building: Building;
  onInspectAgent: (agentId: string, masquerade: boolean) => void;
  onReinviteAgent: (agentId: string) => void;
  onOpenNewAgent: () => void;
}

export function AgentsView({
  building,
  onInspectAgent,
  onReinviteAgent,
  onOpenNewAgent,
}: AgentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AgentStatus>('all');
  const occupancy = getOccupancy(building);

  const filtered = building.agents.filter((agent) => {
    if (statusFilter !== 'all' && agent.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      agent.name.toLowerCase().includes(q) ||
      agent.role.toLowerCase().includes(q) ||
      agent.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E6EC] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Agents Roster
          </h1>
          <p className="mt-1 text-sm text-[#475569] tabular-nums">
            {occupancy.occupied} of {occupancy.maxRooms} rooms occupied. Fired agents are permanently barred from re-invitation.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewAgent}
          disabled={occupancy.isFull}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Agent
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, role, email..."
            aria-label="Filter agents"
            className="w-full rounded-md border border-[#E2E6EC] bg-white pl-9 pr-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="inline-flex items-center rounded-md border border-[#E2E6EC] bg-white p-0.5 self-start">
          {(['all', 'active', 'left', 'fired'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-lg border border-[#E2E6EC] bg-white overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[#0F172A]">No matching agents</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Adjust your filter or add a new specialist to an available room.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#FAFBFC] text-left text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Room</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Context</th>
                <th className="px-4 py-3 text-right">Penalty</th>
                <th className="px-4 py-3 text-right">Files / Git</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F5]">
              {filtered.map((agent) => {
                const ctx = trimContextWindow(
                  agent.systemPrompt,
                  agent.history,
                  building.config.contextTokenBudget,
                );
                const pen = calculateRecencyPenalty(
                  building.currentTurn,
                  agent.lastTurnNumber,
                  agent.lastSleepReason,
                  building.config.recencyBasePenalty,
                );
                const reinvite = canReinviteAgent(agent, building);
                const isAwake = building.awakeAgentId === agent.id && agent.status === 'active';

                return (
                  <tr key={agent.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F172A]">{agent.name}</div>
                      <div className="text-xs text-[#64748B]">
                        {agent.role} · <span className="font-mono">{agent.email}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#475569]">
                      {agent.status === 'active'
                        ? `Room ${String(agent.roomNumber).padStart(2, '0')}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {agent.status === 'active' ? (
                        <span className={isAwake ? 'font-semibold text-[#1D4ED8]' : 'text-[#15803D]'}>
                          {isAwake ? 'Awake' : 'Active'}
                        </span>
                      ) : agent.status === 'left' ? (
                        <span className="text-[#B45309]">Left (re-invitable)</span>
                      ) : (
                        <span className="font-medium text-[#B91C1C]">Fired (barred)</span>
                      )}
                      {agent.status === 'active' && agent.lastSleepReason !== 'none' && (
                        <div className="text-[11px] text-[#64748B]">
                          Last: {agent.lastSleepReason === 'graceful' ? 'graceful (½)' : 'timeout'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      <div className="text-[#0F172A]">{ctx.utilizationPct}%</div>
                      <div className="text-[11px] text-[#64748B]">
                        {ctx.evicted.length} evicted
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#475569]">
                      {agent.status === 'active' ? `-${pen.effectivePenalty}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#475569]">
                      {agent.files.length} / {agent.commits.length}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectAgent(agent.id, false)}
                          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5]"
                          aria-label={`Spy on ${agent.name}`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Spy
                        </button>
                        {agent.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onInspectAgent(agent.id, true)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                            aria-label={`Masquerade as ${agent.name}`}
                          >
                            <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
                            Act
                          </button>
                        )}
                        {agent.status === 'left' && (
                          <button
                            type="button"
                            onClick={() => onReinviteAgent(agent.id)}
                            disabled={!reinvite.allowed}
                            title={reinvite.reason || 'Re-invite agent into a vacant room'}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#F0FDF4] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Re-invite
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
