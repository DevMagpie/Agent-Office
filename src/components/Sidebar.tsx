import {
  Building2,
  Eye,
  LayoutGrid,
  Mail,
  Plus,
  Scale,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { getOccupancy } from '../simulation/engine';
import type { Building, OllamaStatus } from '../simulation/types';

export type NavView = 'floor' | 'agents' | 'inspector' | 'mailroom' | 'programs' | 'governance';

interface SidebarProps {
  buildings: Building[];
  activeBuilding: Building;
  activeView: NavView;
  paused: boolean;
  ollamaStatus: OllamaStatus | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectBuilding: (buildingId: string) => void;
  onSelectView: (view: NavView) => void;
  onOpenNewBuilding: () => void;
}

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof LayoutGrid }> = [
  { id: 'floor', label: 'Floor', icon: LayoutGrid },
  { id: 'agents', label: 'Agents', icon: Users },
  { id: 'inspector', label: 'Inspector', icon: Eye },
  { id: 'mailroom', label: 'Mailroom', icon: Mail },
  { id: 'programs', label: 'Programs', icon: Wrench },
  { id: 'governance', label: 'Governance', icon: Scale },
];

export function Sidebar({
  buildings,
  activeBuilding,
  activeView,
  paused,
  ollamaStatus,
  mobileOpen,
  onCloseMobile,
  onSelectBuilding,
  onSelectView,
  onOpenNewBuilding,
}: SidebarProps) {
  const occupancy = getOccupancy(activeBuilding);
  const awakeAgent = activeBuilding.agents.find(
    (a) => a.id === activeBuilding.awakeAgentId && a.status === 'active',
  );
  const openVotesCount = activeBuilding.votes.filter((v) => v.status === 'open').length;

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E6EC]">
      {/* Brand Wordmark */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#E2E6EC]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0F172A] text-white">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight text-[#0F172A] whitespace-nowrap">
            Quarters
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-md p-1.5 text-[#475569] hover:bg-[#F0F2F5]"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Building Switcher */}
      <div className="px-4 py-4 border-b border-[#E2E6EC]">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="building-select"
            className="text-xs font-medium text-[#64748B]"
          >
            Building
          </label>
          <button
            type="button"
            onClick={onOpenNewBuilding}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New
          </button>
        </div>
        <select
          id="building-select"
          value={activeBuilding.id}
          onChange={(e) => onSelectBuilding(e.target.value)}
          className="w-full rounded-md border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
        >
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-[#64748B] tabular-nums">
          {activeBuilding.type.charAt(0).toUpperCase() + activeBuilding.type.slice(1)} ·{' '}
          {occupancy.occupied}/{occupancy.maxRooms} rooms · Turn {activeBuilding.currentTurn}
        </p>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#475569] hover:bg-[#F0F2F5] hover:text-[#0F172A]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {item.id === 'governance' && openVotesCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#B45309]">
                  {openVotesCount} open
                </span>
              )}
              {item.id === 'mailroom' && activeBuilding.emails.length > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#64748B]">
                  {activeBuilding.emails.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Operational Summary (real state only) */}
      <div className="border-t border-[#E2E6EC] px-4 py-3.5 text-xs space-y-2 bg-[#FAFBFC]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748B]">System</span>
          <span
            className={`font-medium ${paused ? 'text-[#B45309]' : 'text-[#15803D]'}`}
          >
            {paused ? 'Paused' : 'Running'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748B]">GPU Turn</span>
          <span className="font-medium text-[#0F172A] truncate">
            {awakeAgent ? awakeAgent.name : 'Idle'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748B]">Ollama</span>
          <span
            className={`font-medium truncate ${
              ollamaStatus?.connected ? 'text-[#15803D]' : 'text-[#B45309]'
            }`}
          >
            {ollamaStatus === null
              ? 'Checking'
              : ollamaStatus.connected
                ? `Connected (${ollamaStatus.models.length})`
                : 'Offline'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
