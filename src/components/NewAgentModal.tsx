import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface NewAgentModalProps {
  open: boolean;
  buildingName: string;
  availableRooms: number;
  maxRooms: number;
  availableModels: string[];
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    role: string;
    systemPrompt: string;
    modelOverride?: string;
  }) => Promise<void>;
}

export function NewAgentModal({
  open,
  buildingName,
  availableRooms,
  maxRooms,
  availableModels,
  onClose,
  onCreate,
}: NewAgentModalProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [modelOverride, setModelOverride] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (availableRooms <= 0) {
      setError(`Building is at capacity (${maxRooms} rooms occupied).`);
      return;
    }
    if (!name.trim()) {
      setError('Agent name is required.');
      return;
    }
    if (!systemPrompt.trim()) {
      setError('Base system prompt is required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        name: name.trim(),
        role: role.trim() || 'Specialist',
        systemPrompt: systemPrompt.trim(),
        modelOverride: modelOverride.trim() || undefined,
      });
      setName('');
      setRole('');
      setSystemPrompt('');
      setModelOverride('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create agent.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-agent-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[#E2E6EC] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E6EC]">
          <div>
            <h2 id="new-agent-title" className="font-display text-lg font-semibold text-[#0F172A]">
              Add Agent
            </h2>
            <p className="text-xs text-[#64748B] tabular-nums">
              {buildingName} · {availableRooms} of {maxRooms} rooms vacant
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F0F2F5]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <p className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="agent-name" className="block text-xs font-medium text-[#475569] mb-1">
                Full Name
              </label>
              <input
                id="agent-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Hannah Sato"
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="agent-role" className="block text-xs font-medium text-[#475569] mb-1">
                Role or Unit
              </label>
              <input
                id="agent-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Compliance Specialist"
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="agent-prompt" className="block text-xs font-medium text-[#475569] mb-1">
              Base System Prompt (Pinned Identity)
            </label>
            <textarea
              id="agent-prompt"
              rows={5}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="You are Hannah Sato, Compliance Specialist. You review hardware certifications, request spec sheets via email, and document audit findings in your workspace."
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              required
            />
            <p className="mt-1 text-xs text-[#64748B]">
              Never evicted from the top of context. Both the agent and human operator can revise it later.
            </p>
          </div>

          <div>
            <label htmlFor="agent-model" className="block text-xs font-medium text-[#475569] mb-1">
              Model Override (optional)
            </label>
            <input
              id="agent-model"
              type="text"
              list="ollama-model-options"
              value={modelOverride}
              onChange={(e) => setModelOverride(e.target.value)}
              placeholder="Uses building default model"
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
            <datalist id="ollama-model-options">
              {availableModels.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E2E6EC] px-4 py-2 text-sm font-medium text-[#475569] hover:bg-[#F0F2F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || availableRooms <= 0}
              className="rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {submitting ? 'Adding...' : 'Add Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
