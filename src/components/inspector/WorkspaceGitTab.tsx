import {
  FileText,
  GitCommitHorizontal,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { diffSnapshots } from '../../simulation/engine';
import type { Agent, FileDiff } from '../../simulation/types';

interface WorkspaceGitTabProps {
  agent: Agent;
  masquerade: boolean;
  onRunAction: (tool: string, args: Record<string, unknown>) => Promise<void>;
  onCommitWorkspace: (message: string) => Promise<void>;
}

export function WorkspaceGitTab({
  agent,
  masquerade,
  onRunAction,
  onCommitWorkspace,
}: WorkspaceGitTabProps) {
  const [subMode, setSubMode] = useState<'files' | 'git'>('files');
  const [selectedPath, setSelectedPath] = useState<string>(agent.files[0]?.path ?? '');
  const [draftContent, setDraftContent] = useState<string>(agent.files[0]?.content ?? '');
  const [newFilePath, setNewFilePath] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [selectedCommitIdx, setSelectedCommitIdx] = useState<number>(
    Math.max(0, agent.commits.length - 1),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const file = agent.files.find((f) => f.path === selectedPath) ?? agent.files[0];
    if (file) {
      setSelectedPath(file.path);
      setDraftContent(file.content);
    } else {
      setSelectedPath('');
      setDraftContent('');
    }
  }, [agent.id, agent.files.length]);

  useEffect(() => {
    setSelectedCommitIdx(Math.max(0, agent.commits.length - 1));
  }, [agent.id, agent.commits.length]);

  const handleSelectFile = (path: string) => {
    setSelectedPath(path);
    const found = agent.files.find((f) => f.path === path);
    setDraftContent(found?.content ?? '');
  };

  const handleSaveFile = async () => {
    if (!selectedPath) return;
    setSaving(true);
    try {
      await onRunAction('write_file', { path: selectedPath, content: draftContent });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFile = async () => {
    const p = newFilePath.trim();
    if (!p) return;
    setSaving(true);
    try {
      await onRunAction('write_file', { path: p, content: '' });
      setSelectedPath(p);
      setDraftContent('');
      setNewFilePath('');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFile = async (path: string) => {
    setSaving(true);
    try {
      await onRunAction('delete_file', { path });
    } finally {
      setSaving(false);
    }
  };

  const handleCommit = async () => {
    setSaving(true);
    try {
      await onCommitWorkspace(commitMessage.trim() || `Manual checkpoint for ${agent.name}`);
      setCommitMessage('');
      setSubMode('git');
    } finally {
      setSaving(false);
    }
  };

  const commitsReversed = [...agent.commits].reverse();
  const activeCommit = agent.commits[selectedCommitIdx] ?? null;
  const previousCommit = selectedCommitIdx > 0 ? agent.commits[selectedCommitIdx - 1] : null;
  const diffs: FileDiff[] = activeCommit
    ? diffSnapshots(previousCommit?.snapshot ?? [], activeCommit.snapshot)
    : [];

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Checkpoint Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]">
        <div className="inline-flex items-center rounded-md border border-[#E2E6EC] bg-white p-0.5 self-start">
          <button
            type="button"
            onClick={() => setSubMode('files')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              subMode === 'files'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Files ({agent.files.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode('git')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              subMode === 'git'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Git History ({agent.commits.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:max-w-md justify-end">
          {agent.pendingFileChanges && (
            <span className="text-xs font-medium text-[#B45309] whitespace-nowrap">
              Uncommitted changes
            </span>
          )}
          <input
            type="text"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message (optional)"
            aria-label="Git commit message"
            className="flex-1 min-w-0 rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleCommit}
            className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F0F2F5] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Commit
          </button>
        </div>
      </div>

      {subMode === 'files' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* File Tree */}
          <div className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-3 space-y-3">
            {masquerade && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="notes/draft.md"
                  aria-label="New file path"
                  className="flex-1 min-w-0 rounded border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateFile();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleCreateFile}
                  disabled={saving || !newFilePath.trim()}
                  className="inline-flex items-center gap-1 rounded bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 shrink-0"
                  aria-label="Create file"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New
                </button>
              </div>
            )}

            {agent.files.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                Workspace is empty.
                {masquerade ? ' Create a file above.' : ' Switch to Masquerade to add files.'}
              </p>
            ) : (
              <ul className="space-y-1">
                {agent.files.map((file) => {
                  const selected = file.path === selectedPath;
                  return (
                    <li key={file.path} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleSelectFile(file.path)}
                        className={`flex-1 min-w-0 text-left rounded px-2.5 py-1.5 text-xs font-mono truncate transition-colors ${
                          selected
                            ? 'bg-[#EFF6FF] text-[#1D4ED8] font-medium'
                            : 'text-[#334155] hover:bg-[#EEF1F5]'
                        }`}
                      >
                        {file.path}
                      </button>
                      {masquerade && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(file.path)}
                          className="rounded p-1 text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                          aria-label={`Delete ${file.path}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* File Editor / Viewer */}
          <div className="lg:col-span-2 rounded-md border border-[#E2E6EC] bg-white flex flex-col min-h-[340px]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E2E6EC] bg-[#FAFBFC]">
              <span className="text-xs font-mono text-[#0F172A] truncate">
                {selectedPath || 'No file selected'}
              </span>
              {masquerade && selectedPath && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveFile}
                  className="inline-flex items-center gap-1 rounded bg-[#1D4ED8] px-3 py-1 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  <Save className="h-3 w-3" aria-hidden="true" />
                  Save File
                </button>
              )}
            </div>
            <textarea
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              readOnly={!masquerade || !selectedPath}
              aria-label="Workspace file contents"
              placeholder={
                selectedPath
                  ? 'File is empty.'
                  : 'Select a file from the left tree to inspect its contents.'
              }
              className="flex-1 w-full p-4 font-mono text-xs leading-relaxed text-[#0F172A] bg-white focus:outline-none resize-none read-only:bg-[#FAFBFC]"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Commit List */}
          <div className="rounded-md border border-[#E2E6EC] bg-[#FAFBFC] p-2 space-y-1 max-h-[420px] overflow-y-auto">
            {commitsReversed.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                No git commits yet. Commits are created automatically at the end of every turn.
              </p>
            ) : (
              commitsReversed.map((commit, revIdx) => {
                const origIdx = agent.commits.length - 1 - revIdx;
                const selected = origIdx === selectedCommitIdx;
                return (
                  <button
                    key={commit.hash + revIdx}
                    type="button"
                    onClick={() => setSelectedCommitIdx(origIdx)}
                    className={`w-full text-left rounded p-2.5 transition-colors border ${
                      selected
                        ? 'bg-white border-[#1D4ED8]'
                        : 'bg-transparent border-transparent hover:bg-white hover:border-[#E2E6EC]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-semibold text-[#1D4ED8]">{commit.hash}</span>
                      <span className="text-[#64748B] tabular-nums">
                        Turn {commit.turnNumber}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#0F172A] line-clamp-2">
                      {commit.message}
                    </div>
                    <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                      {commit.changedPaths.length} file(s) ·{' '}
                      {new Date(commit.timestamp).toLocaleString()}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Unified Diff Viewer */}
          <div className="lg:col-span-2 rounded-md border border-[#E2E6EC] bg-white overflow-hidden">
            {activeCommit ? (
              <div>
                <div className="px-4 py-3 border-b border-[#E2E6EC] bg-[#FAFBFC]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {activeCommit.message}
                    </span>
                    <span className="font-mono text-xs text-[#1D4ED8] shrink-0">
                      {activeCommit.hash}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Author: {activeCommit.author} · Turn {activeCommit.turnNumber}
                    {activeCommit.realGitCommitted ? ' · Stored in git repository' : ''}
                  </p>
                </div>

                <div className="p-4 space-y-4 max-h-[360px] overflow-y-auto">
                  {diffs.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      Empty turn checkpoint (no file content changes from previous commit).
                    </p>
                  ) : (
                    diffs.map((diff) => (
                      <div
                        key={diff.path}
                        className="rounded border border-[#E2E6EC] overflow-hidden"
                      >
                        <div className="flex items-center justify-between px-3 py-1.5 bg-[#F8FAFC] border-b border-[#E2E6EC] text-xs font-mono">
                          <span className="text-[#0F172A]">{diff.path}</span>
                          <span className="tabular-nums space-x-2">
                            <span className="capitalize text-[#64748B]">{diff.status}</span>
                            <span className="text-[#15803D]">+{diff.additions}</span>
                            <span className="text-[#B91C1C]">-{diff.deletions}</span>
                          </span>
                        </div>
                        <pre className="text-[11px] leading-5 font-mono overflow-x-auto">
                          {diff.lines.map((line, i) => (
                            <div
                              key={i}
                              className={`px-3 whitespace-pre ${
                                line.type === 'add'
                                  ? 'bg-[#F0FDF4] text-[#14532D]'
                                  : line.type === 'remove'
                                    ? 'bg-[#FEF2F2] text-[#7F1D1D]'
                                    : 'text-[#334155]'
                              }`}
                            >
                              <span className="inline-block w-4 select-none opacity-60">
                                {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                              </span>
                              {line.content}
                            </div>
                          ))}
                        </pre>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Select a commit to inspect its unified diff.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
