import { Play, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Building, CustomProgram, ProgramType } from '../simulation/types';

interface ProgramsViewProps {
  building: Building;
  onCreateProgram: (payload: Partial<CustomProgram>) => Promise<void>;
  onUpdateProgram: (progId: string, payload: Partial<CustomProgram>) => Promise<void>;
  onDeleteProgram: (progId: string) => Promise<void>;
  onRunProgram: (progId: string, action: string, query: string) => Promise<{ ok: boolean; output: string }>;
}

export function ProgramsView({
  building,
  onCreateProgram,
  onUpdateProgram,
  onDeleteProgram,
  onRunProgram,
}: ProgramsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(building.programs[0]?.id ?? '');
  const [creating, setCreating] = useState(false);

  // Create form
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ProgramType>('wiki');
  const [newDesc, setNewDesc] = useState('');

  // Add wiki entry form
  const [entryTitle, setEntryTitle] = useState('');
  const [entrySlug, setEntrySlug] = useState('');
  const [entryCategory, setEntryCategory] = useState('Policy');
  const [entryBody, setEntryBody] = useState('');

  // Test runner
  const [testAction, setTestAction] = useState('list');
  const [testQuery, setTestQuery] = useState('');
  const [testOutput, setTestOutput] = useState('');

  const active =
    building.programs.find((p) => p.id === selectedId) ?? building.programs[0] ?? null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateProgram({
      name: newName.trim(),
      type: newType,
      description: newDesc.trim() || `Offline ${newType} workspace tool`,
      enabled: true,
    });
    setNewName('');
    setNewDesc('');
    setCreating(false);
  };

  const handleAddWikiEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!active || active.type !== 'wiki' || !entryTitle.trim() || !entryBody.trim()) return;
    const slug =
      entrySlug.trim() ||
      entryTitle
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
    const nextEntries = [
      ...(active.wikiEntries ?? []),
      {
        id: `wk-${Date.now()}`,
        slug,
        title: entryTitle.trim(),
        category: entryCategory.trim() || 'General',
        body: entryBody.trim(),
        updatedAt: new Date().toISOString(),
      },
    ];
    await onUpdateProgram(active.id, { wikiEntries: nextEntries });
    setEntryTitle('');
    setEntrySlug('');
    setEntryBody('');
  };

  const handleTestRun = async () => {
    if (!active) return;
    const action =
      active.type === 'calculator' ? 'calc' : active.type === 'table' ? 'query' : testAction;
    const res = await onRunProgram(active.id, action, testQuery);
    setTestOutput(res.output);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E6EC] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Offline Programs
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Add bespoke local tools (wikis, lookup tables, safe calculators) to agents&apos; computers without granting internet access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Program
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-4 max-w-2xl"
        >
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Install Offline Program
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="prog-name" className="block text-xs font-medium text-[#475569] mb-1">
                Program Name
              </label>
              <input
                id="prog-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Engineering Design Wiki"
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="prog-type" className="block text-xs font-medium text-[#475569] mb-1">
                Tool Type
              </label>
              <select
                id="prog-type"
                value={newType}
                onChange={(e) => setNewType(e.target.value as ProgramType)}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="wiki">Wiki Browser</option>
                <option value="table">Lookup Table</option>
                <option value="calculator">Safe Calculator</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="prog-desc" className="block text-xs font-medium text-[#475569] mb-1">
              Description shown to agents
            </label>
            <input
              id="prog-desc"
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Browse internal specs and engineering guidelines offline."
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
            >
              Install Program
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-md border border-[#E2E6EC] px-4 py-2 text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Program List */}
        <div className="rounded-lg border border-[#E2E6EC] bg-white divide-y divide-[#F0F2F5]">
          {building.programs.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#64748B]">No programs installed.</p>
          ) : (
            building.programs.map((prog) => (
              <button
                key={prog.id}
                type="button"
                onClick={() => {
                  setSelectedId(prog.id);
                  setTestOutput('');
                  setTestAction(prog.type === 'wiki' ? 'search' : prog.type === 'table' ? 'query' : 'calc');
                }}
                className={`w-full text-left p-4 transition-colors ${
                  active?.id === prog.id ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">{prog.name}</span>
                  <span
                    className={`text-[11px] font-medium ${
                      prog.enabled ? 'text-[#15803D]' : 'text-[#64748B]'
                    }`}
                  >
                    {prog.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  {prog.type.toUpperCase()} · {prog.description}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Program Details & Live Sandbox Test */}
        <div className="lg:col-span-2 rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-5">
          {!active ? (
            <p className="py-10 text-center text-xs text-[#64748B]">
              Select a program on the left to inspect or test it.
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E6EC] pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                    {active.name}
                  </h2>
                  <p className="text-xs text-[#64748B]">{active.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateProgram(active.id, { enabled: !active.enabled })}
                    className="rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5]"
                  >
                    {active.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProgram(active.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>

              {/* Test Runner */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#0F172A]">Test Offline Tool</h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  {active.type === 'wiki' && (
                    <select
                      aria-label="Test action"
                      value={testAction}
                      onChange={(e) => setTestAction(e.target.value)}
                      className="rounded-md border border-[#E2E6EC] px-2.5 py-2 text-xs text-[#0F172A]"
                    >
                      <option value="list">List Articles</option>
                      <option value="search">Search</option>
                      <option value="read">Read Slug</option>
                    </select>
                  )}
                  <input
                    type="text"
                    value={testQuery}
                    onChange={(e) => setTestQuery(e.target.value)}
                    placeholder={
                      active.type === 'calculator'
                        ? 'e.g. 250 * 18.10 + 2100'
                        : 'Search keyword or slug...'
                    }
                    aria-label="Test query input"
                    className="flex-1 rounded-md border border-[#E2E6EC] px-3 py-2 text-xs font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleTestRun}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E293B] whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Run
                  </button>
                </div>
                {testOutput && (
                  <pre className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-3.5 text-xs font-mono text-[#0F172A] whitespace-pre-wrap overflow-x-auto">
                    {testOutput}
                  </pre>
                )}
              </div>

              {/* Wiki Article Manager */}
              {active.type === 'wiki' && (
                <div className="pt-4 border-t border-[#E2E6EC] space-y-4">
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    Wiki Articles ({active.wikiEntries?.length ?? 0})
                  </h3>

                  <form
                    onSubmit={handleAddWikiEntry}
                    className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={entryTitle}
                        onChange={(e) => setEntryTitle(e.target.value)}
                        placeholder="Article title"
                        aria-label="Wiki article title"
                        className="rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                        required
                      />
                      <input
                        type="text"
                        value={entrySlug}
                        onChange={(e) => setEntrySlug(e.target.value)}
                        placeholder="slug-optional"
                        aria-label="Wiki article slug"
                        className="rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-mono text-[#0F172A]"
                      />
                      <input
                        type="text"
                        value={entryCategory}
                        onChange={(e) => setEntryCategory(e.target.value)}
                        placeholder="Category"
                        aria-label="Wiki article category"
                        className="rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={entryBody}
                      onChange={(e) => setEntryBody(e.target.value)}
                      placeholder="Write offline reference documentation..."
                      aria-label="Wiki article body"
                      className="w-full rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                      required
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
                    >
                      Add Article
                    </button>
                  </form>

                  <div className="divide-y divide-[#F0F2F5] border border-[#E2E6EC] rounded-md">
                    {(active.wikiEntries ?? []).map((entry) => (
                      <div key={entry.id} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F172A]">{entry.title}</span>
                          <span className="font-mono text-[#64748B]">
                            {entry.category} · {entry.slug}
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] whitespace-pre-wrap">{entry.body}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Table Preview */}
              {active.type === 'table' && (
                <div className="pt-4 border-t border-[#E2E6EC] overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E6EC] text-left text-[#64748B]">
                        {(active.tableColumns ?? []).map((col) => (
                          <th key={col} className="py-2 pr-4 font-medium">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2F5]">
                      {(active.tableRows ?? []).map((row) => (
                        <tr key={row.id}>
                          {(active.tableColumns ?? []).map((col) => (
                            <td key={col} className="py-2 pr-4 font-mono tabular-nums text-[#0F172A]">
                              {String(row.values[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
