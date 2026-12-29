import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { BuildingType } from '../simulation/types';

interface NewBuildingModalProps {
  open: boolean;
  defaultModel: string;
  onClose: () => void;
  onCreate: (payload: {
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
  }) => Promise<void>;
}

export function NewBuildingModal({
  open,
  defaultModel,
  onClose,
  onCreate,
}: NewBuildingModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<BuildingType>('office');
  const [description, setDescription] = useState('');
  const [maxRooms, setMaxRooms] = useState(25);
  const [contextTokenBudget, setContextTokenBudget] = useState(1200);
  const [wallTimeSeconds, setWallTimeSeconds] = useState(90);
  const [dieSides, setDieSides] = useState(20);
  const [recencyBasePenalty, setRecencyBasePenalty] = useState(10);
  const [maxTotalTurns, setMaxTotalTurns] = useState(0);
  const [model, setModel] = useState(defaultModel || 'llama3.2');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a building name.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        name: name.trim(),
        type,
        description: description.trim(),
        maxRooms,
        contextTokenBudget,
        wallTimeSeconds,
        dieSides,
        recencyBasePenalty,
        maxTotalTurns,
        defaultModel: model.trim() || 'llama3.2',
      });
      setName('');
      setDescription('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create building.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-building-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[#E2E6EC] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E6EC]">
          <h2 id="new-building-title" className="font-display text-lg font-semibold text-[#0F172A]">
            New Building
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F0F2F5]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <p className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="bldg-name" className="block text-xs font-medium text-[#475569] mb-1">
                Building Name
              </label>
              <input
                id="bldg-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Northstar Design Studio"
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="bldg-type" className="block text-xs font-medium text-[#475569] mb-1">
                Type
              </label>
              <select
                id="bldg-type"
                value={type}
                onChange={(e) => setType(e.target.value as BuildingType)}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="office">Office</option>
                <option value="business">Business</option>
                <option value="apartment">Apartment</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="bldg-desc" className="block text-xs font-medium text-[#475569] mb-1">
              Scenario Description
            </label>
            <textarea
              id="bldg-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the building's shared problem, norms, or constraints."
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-1">
            <div>
              <label htmlFor="bldg-rooms" className="block text-xs font-medium text-[#475569] mb-1">
                Max Rooms
              </label>
              <input
                id="bldg-rooms"
                type="number"
                min={1}
                max={100}
                value={maxRooms}
                onChange={(e) => setMaxRooms(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bldg-ctx" className="block text-xs font-medium text-[#475569] mb-1">
                Context Tokens
              </label>
              <input
                id="bldg-ctx"
                type="number"
                min={256}
                max={32000}
                step={128}
                value={contextTokenBudget}
                onChange={(e) => setContextTokenBudget(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bldg-wall" className="block text-xs font-medium text-[#475569] mb-1">
                Wall-Time (s)
              </label>
              <input
                id="bldg-wall"
                type="number"
                min={10}
                max={600}
                value={wallTimeSeconds}
                onChange={(e) => setWallTimeSeconds(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bldg-die" className="block text-xs font-medium text-[#475569] mb-1">
                Die Sides
              </label>
              <input
                id="bldg-die"
                type="number"
                min={2}
                max={100}
                value={dieSides}
                onChange={(e) => setDieSides(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bldg-pen" className="block text-xs font-medium text-[#475569] mb-1">
                Recency Penalty
              </label>
              <input
                id="bldg-pen"
                type="number"
                min={0}
                max={50}
                value={recencyBasePenalty}
                onChange={(e) => setRecencyBasePenalty(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bldg-turns" className="block text-xs font-medium text-[#475569] mb-1">
                Max Turns (0=∞)
              </label>
              <input
                id="bldg-turns"
                type="number"
                min={0}
                max={10000}
                value={maxTotalTurns}
                onChange={(e) => setMaxTotalTurns(Number(e.target.value))}
                className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bldg-model" className="block text-xs font-medium text-[#475569] mb-1">
              Default Ollama Model
            </label>
            <input
              id="bldg-model"
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="llama3.2"
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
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
              disabled={submitting}
              className="rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create Building'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
