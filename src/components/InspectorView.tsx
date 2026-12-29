import {
  BookOpen,
  Contact,
  Eye,
  FolderGit2,
  History,
  LogOut,
  Mail,
  Moon,
  Save,
  Search,
  StickyNote,
  UserCog,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  HUMAN_EMAIL,
  HUMAN_ID,
  HUMAN_NAME,
  trimContextWindow,
} from '../simulation/engine';
import type { Building } from '../simulation/types';
import { AgentMailTab } from './inspector/AgentMailTab';
import { WorkspaceGitTab } from './inspector/WorkspaceGitTab';

export type InspectorTab =
  | 'identity'
  | 'history'
  | 'workspace'
  | 'mail'
  | 'contacts'
  | 'notes'
  | 'programs';

interface InspectorViewProps {
  building: Building;
  selectedAgentId: string | null;
  masquerade: boolean;
  onSelectAgent: (agentId: string) => void;
  onToggleMasquerade: (value: boolean) => void;
  onUpdateAgentPrompt: (agentId: string, systemPrompt: string, role?: string) => Promise<void>;
  onRunAction: (
    agentId: string,
    tool: string,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; observation: string }>;
  onCommitWorkspace: (agentId: string, message: string) => Promise<void>;
}

const TABS: Array<{ id: InspectorTab; label: string; icon: typeof BookOpen }> = [
  { id: 'identity', label: 'Identity & Context', icon: BookOpen },
  { id: 'history', label: 'Full History', icon: History },
  { id: 'workspace', label: 'Workspace & Git', icon: FolderGit2 },
  { id: 'mail', label: 'Mail', icon: Mail },
  { id: 'contacts', label: 'Contacts', icon: Contact },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'programs', label: 'Programs', icon: Wrench },
];

export function InspectorView({
  building,
  selectedAgentId,
  masquerade,
  onSelectAgent,
  onToggleMasquerade,
  onUpdateAgentPrompt,
  onRunAction,
  onCommitWorkspace,
}: InspectorViewProps) {
  const agent =
    building.agents.find((a) => a.id === selectedAgentId) ?? building.agents[0] ?? null;

  const [tab, setTab] = useState<InspectorTab>('identity');
  const [promptDraft, setPromptDraft] = useState(agent?.systemPrompt ?? '');
  const [historyQuery, setHistoryQuery] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteQuery, setNoteQuery] = useState('');
  const [contactQuery, setContactQuery] = useState('');
  const [contactDrafts, setContactDrafts] = useState<Record<string, string>>({});
  const [progId, setProgId] = useState<string>(building.programs[0]?.id ?? '');
  const [progAction, setProgAction] = useState('list');
  const [progQuery, setProgQuery] = useState('');
  const [progOutput, setProgOutput] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [invitePrompt, setInvitePrompt] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPromptDraft(agent?.systemPrompt ?? '');
    if (agent) {
      const map: Record<string, string> = {};
      for (const cn of agent.contactNotes) map[cn.contactId] = cn.note;
      setContactDrafts(map);
    }
  }, [agent?.id, agent?.systemPrompt]);

  useEffect(() => {
    if (!building.programs.some((p) => p.id === progId)) {
      setProgId(building.programs[0]?.id ?? '');
    }
  }, [building.programs, progId]);

  if (!agent) {
    return (
      <div className="rounded-lg border border-[#E2E6EC] bg-white p-12 text-center">
        <p className="text-sm font-semibold text-[#0F172A]">No agents in this building yet</p>
        <p className="mt-1 text-xs text-[#64748B]">
          Add an agent from the Floor or Agents view to inspect their workspace and context.
        </p>
      </div>
    );
  }

  const contextReport = trimContextWindow(
    agent.systemPrompt,
    agent.history,
    building.config.contextTokenBudget,
  );
  const evictedIds = new Set(contextReport.evicted.map((e) => e.id));

  const filteredHistory = agent.history
    .filter((entry) => {
      const q = historyQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.content.toLowerCase().includes(q) ||
        entry.kind.toLowerCase().includes(q)
      );
    })
    .slice()
    .reverse();

  const filteredNotes = agent.notes.filter((n) => {
    const q = noteQuery.trim().toLowerCase();
    if (!q) return true;
    return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
  });

  const contacts = [
    { id: HUMAN_ID, name: HUMAN_NAME, role: 'Building Operator', email: HUMAN_EMAIL, status: 'active' },
    ...building.agents
      .filter((a) => a.id !== agent.id)
      .map((a) => ({ id: a.id, name: a.name, role: a.role, email: a.email, status: a.status })),
  ].filter((c) => {
    const q = contactQuery.trim().toLowerCase();
    if (!q) return true;
    const note = contactDrafts[c.id] ?? '';
    return (
      c.name.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      note.toLowerCase().includes(q)
    );
  });

  const handleSavePrompt = async () => {
    if (!promptDraft.trim()) return;
    setSaving(true);
    try {
      await onUpdateAgentPrompt(agent.id, promptDraft.trim());
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNote = async () => {
    if (!noteContent.trim()) return;
    setSaving(true);
    try {
      await onRunAction(agent.id, 'write_note', {
        title: noteTitle.trim() || 'Untitled Note',
        content: noteContent.trim(),
      });
      setNoteTitle('');
      setNoteContent('');
    } finally {
      setSaving(false);
    }
  };

  const handleRunProgram = async () => {
    if (!progId) return;
    setSaving(true);
    try {
      const res = await onRunAction(agent.id, 'run_program', {
        programId: progId,
        action: progAction,
        query: progQuery,
      });
      setProgOutput(res.observation);
    } finally {
      setSaving(false);
    }
  };

  const selectedProgram = building.programs.find((p) => p.id === progId);

  return (
    <div className="space-y-5">
      {/* Agent Switcher & Spy/Masquerade Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E6EC] pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <select
            aria-label="Select agent to inspect"
            value={agent.id}
            onChange={(e) => onSelectAgent(e.target.value)}
            className="rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          >
            {building.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.status === 'active' ? `Room ${a.roomNumber}` : a.status}
              </option>
            ))}
          </select>
          <div className="text-xs text-[#64748B]">
            {agent.role} · <span className="font-mono">{agent.email}</span> ·{' '}
            <span className="capitalize">{agent.status}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#E2E6EC] bg-white p-0.5">
            <button
              type="button"
              onClick={() => onToggleMasquerade(false)}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                !masquerade
                  ? 'bg-[#F0F2F5] text-[#0F172A]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Spy Mode
            </button>
            <button
              type="button"
              onClick={() => onToggleMasquerade(true)}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                masquerade
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
              Masquerade
            </button>
          </div>

          {masquerade && agent.status === 'active' && (
            <>
              <button
                type="button"
                onClick={() =>
                  onRunAction(agent.id, 'sleep', {
                    summary: 'Gracefully yielded turn via masquerade',
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#F0FDF4] whitespace-nowrap"
              >
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                Sleep (½ Penalty)
              </button>
              <button
                type="button"
                onClick={() =>
                  onRunAction(agent.id, 'leave_building', {
                    reason: 'Stepped away voluntarily via masquerade',
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#B45309] hover:bg-[#FEF3C7] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Leave
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode Notice */}
      {masquerade && (
        <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-xs text-[#1E3A8A]">
          Masquerade active: actions you take here execute as <strong>{agent.name}</strong>, record directly into their history, and stage workspace changes for the next git commit.
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E6EC]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[#1D4ED8] text-[#1D4ED8]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="rounded-lg border border-[#E2E6EC] bg-white p-5">
        {tab === 'identity' && (
          <div className="space-y-5">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0F172A]">
                    Pinned Base System Prompt
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Always remains at the top of context. Older history entries vanish as context fills.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving || promptDraft.trim() === agent.systemPrompt.trim()}
                  onClick={handleSavePrompt}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 self-start sm:self-auto"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Identity Prompt
                </button>
              </div>
              <textarea
                rows={7}
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                aria-label="Base system prompt"
                className="w-full rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-3.5 text-sm leading-relaxed text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Context Window Budget Breakdown */}
            <div className="pt-4 border-t border-[#E2E6EC] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#0F172A]">Live Context Window Usage</span>
                <span className="font-mono tabular-nums text-[#475569]">
                  {contextReport.totalTokens} / {contextReport.budget} tokens ({contextReport.utilizationPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-[#F0F2F5] overflow-hidden flex">
                <div
                  className="bg-[#0F172A] h-full"
                  style={{
                    width: `${Math.min(100, (contextReport.systemTokens / contextReport.budget) * 100)}%`,
                  }}
                  title={`Pinned identity: ${contextReport.systemTokens} tokens`}
                />
                <div
                  className="bg-[#1D4ED8] h-full"
                  style={{
                    width: `${Math.min(100, (contextReport.historyTokens / contextReport.budget) * 100)}%`,
                  }}
                  title={`Active history: ${contextReport.historyTokens} tokens`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B] tabular-nums">
                <span>Pinned Prompt: {contextReport.systemTokens} tok</span>
                <span>In-Context History: {contextReport.inContext.length} entries ({contextReport.historyTokens} tok)</span>
                <span className="text-[#B45309]">Evicted (searchable): {contextReport.evicted.length} entries</span>
              </div>
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 sm:max-w-sm">
                <Search
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Search thoughts, speech, actions..."
                  aria-label="Search agent history"
                  className="w-full rounded-md border border-[#E2E6EC] bg-white pl-9 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <span className="text-xs text-[#64748B] tabular-nums">
                Showing {filteredHistory.length} of {agent.history.length} total records
              </span>
            </div>

            {filteredHistory.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">No history entries match.</p>
            ) : (
              <div className="divide-y divide-[#F0F2F5] border border-[#E2E6EC] rounded-md">
                {filteredHistory.map((entry) => {
                  const evicted = evictedIds.has(entry.id);
                  return (
                    <div key={entry.id} className="p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-[#64748B]">
                            Turn {entry.turnNumber}
                          </span>
                          <span className="font-medium text-[#0F172A] capitalize">
                            {entry.kind.replace('_', ' ')}
                          </span>
                          {entry.actor === 'human_masquerade' && (
                            <span className="text-[#1D4ED8]">via masquerade</span>
                          )}
                          <span
                            className={
                              evicted ? 'text-[#B45309]' : 'text-[#15803D]'
                            }
                          >
                            {evicted ? 'Evicted from context' : 'In context'}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                          {entry.tokens} tok · {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-[#334155]">{entry.summary}</div>
                      <p className="text-xs text-[#475569] whitespace-pre-wrap leading-relaxed">
                        {entry.content}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'workspace' && (
          <WorkspaceGitTab
            agent={agent}
            masquerade={masquerade}
            onRunAction={(tool, args) => onRunAction(agent.id, tool, args).then(() => undefined)}
            onCommitWorkspace={(msg) => onCommitWorkspace(agent.id, msg)}
          />
        )}

        {tab === 'mail' && (
          <AgentMailTab
            building={building}
            agent={agent}
            masquerade={masquerade}
            onRunAction={(tool, args) => onRunAction(agent.id, tool, args).then(() => undefined)}
          />
        )}

        {tab === 'contacts' && (
          <div className="space-y-4">
            <div className="relative max-w-sm">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder="Search contact book or private notes..."
                aria-label="Search contact book"
                className="w-full rounded-md border border-[#E2E6EC] bg-white pl-9 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="divide-y divide-[#F0F2F5] border border-[#E2E6EC] rounded-md">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#0F172A]">
                      {contact.name}{' '}
                      <span className="text-xs font-normal text-[#64748B]">
                        · {contact.role} · {contact.status}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[#64748B]">{contact.email}</div>
                  </div>
                  <div className="flex items-center gap-2 w-full md:w-96">
                    <input
                      type="text"
                      value={contactDrafts[contact.id] ?? ''}
                      onChange={(e) =>
                        setContactDrafts((prev) => ({ ...prev, [contact.id]: e.target.value }))
                      }
                      readOnly={!masquerade}
                      placeholder="Private note next to contact..."
                      aria-label={`Private note for ${contact.name}`}
                      className="flex-1 rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-xs text-[#0F172A] read-only:bg-[#FAFBFC] focus:border-[#1D4ED8] focus:outline-none"
                    />
                    {masquerade && (
                      <button
                        type="button"
                        onClick={() =>
                          onRunAction(agent.id, 'set_contact_note', {
                            contactId: contact.id,
                            note: contactDrafts[contact.id] ?? '',
                          })
                        }
                        className="rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap"
                      >
                        Save
                      </button>
                    )}
                    {masquerade && contact.status === 'left' && (
                      <button
                        type="button"
                        onClick={() =>
                          onRunAction(agent.id, 'reinvite_agent', {
                            agentId: contact.id,
                            message: `Re-invited by ${agent.name}`,
                          })
                        }
                        className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#DCFCE7] whitespace-nowrap"
                      >
                        Re-invite
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {masquerade && (
              <div className="pt-4 border-t border-[#E2E6EC] space-y-3">
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Invite New Agent as {agent.name}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="New agent name"
                    aria-label="Invited agent name"
                    className="rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs text-[#0F172A]"
                  />
                  <input
                    type="text"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    placeholder="Role (e.g. Compliance Analyst)"
                    aria-label="Invited agent role"
                    className="rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs text-[#0F172A]"
                  />
                </div>
                <textarea
                  rows={2}
                  value={invitePrompt}
                  onChange={(e) => setInvitePrompt(e.target.value)}
                  placeholder="Design the invited agent's base system prompt..."
                  aria-label="Invited agent base system prompt"
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  disabled={saving || !inviteName.trim() || !invitePrompt.trim()}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onRunAction(agent.id, 'invite_agent', {
                        name: inviteName.trim(),
                        role: inviteRole.trim() || 'Specialist',
                        systemPrompt: invitePrompt.trim(),
                      });
                      setInviteName('');
                      setInviteRole('');
                      setInvitePrompt('');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="rounded-md bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  Send Invite
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative max-w-xs flex-1">
                <Search
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={noteQuery}
                  onChange={(e) => setNoteQuery(e.target.value)}
                  placeholder="Search personal notes..."
                  aria-label="Search personal notes"
                  className="w-full rounded-md border border-[#E2E6EC] bg-white pl-9 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <span className="text-xs text-[#64748B] tabular-nums">
                {filteredNotes.length} notes
              </span>
            </div>

            {masquerade && (
              <div className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-3.5 space-y-2.5">
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Note title"
                  aria-label="New note title"
                  className="w-full rounded border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write a private reminder for this agent..."
                  aria-label="New note content"
                  className="w-full rounded border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={saving || !noteContent.trim()}
                  onClick={handleSaveNote}
                  className="rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  Save Note
                </button>
              </div>
            )}

            {filteredNotes.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">No personal notes saved.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-md border border-[#E2E6EC] bg-white p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#0F172A]">{note.title}</h3>
                      <span className="text-[11px] text-[#94A3B8] tabular-nums">
                        {new Date(note.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed whitespace-pre-wrap">
                      {note.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'programs' && (
          <div className="space-y-4">
            <p className="text-xs text-[#64748B]">
              Run offline workspace programs installed by the human operator without granting internet access.
            </p>
            {building.programs.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                No programs installed in this building.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    aria-label="Select program"
                    value={progId}
                    onChange={(e) => {
                      setProgId(e.target.value);
                      const next = building.programs.find((p) => p.id === e.target.value);
                      if (next?.type === 'calculator') setProgAction('calc');
                      else if (next?.type === 'table') setProgAction('query');
                      else setProgAction('search');
                    }}
                    className="rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                  >
                    {building.programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type}){p.enabled ? '' : ' — disabled'}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Program action"
                    value={progAction}
                    onChange={(e) => setProgAction(e.target.value)}
                    className="rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {selectedProgram?.type === 'wiki' && (
                      <>
                        <option value="list">List Articles</option>
                        <option value="search">Search Wiki</option>
                        <option value="read">Read by Slug</option>
                      </>
                    )}
                    {selectedProgram?.type === 'table' && <option value="query">Query Rows</option>}
                    {selectedProgram?.type === 'calculator' && (
                      <option value="calc">Evaluate Formula</option>
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={saving || !masquerade}
                    onClick={handleRunProgram}
                    title={!masquerade ? 'Switch to Masquerade to invoke as this agent' : undefined}
                    className="rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    Run as {agent.name.split(' ')[0]}
                  </button>
                </div>

                <input
                  type="text"
                  value={progQuery}
                  onChange={(e) => setProgQuery(e.target.value)}
                  placeholder={
                    selectedProgram?.type === 'calculator'
                      ? '250 * 18.10 + 2100'
                      : 'Query, slug, or filter text...'
                  }
                  aria-label="Program input query"
                  className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-xs font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />

                {progOutput && (
                  <pre className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-3.5 text-xs font-mono text-[#0F172A] whitespace-pre-wrap overflow-x-auto">
                    {progOutput}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
