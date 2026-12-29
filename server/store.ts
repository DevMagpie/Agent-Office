import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  generateCommitHash,
  normalizeWorkspacePath,
} from '../src/simulation/engine';
import { createSeedState } from '../src/simulation/seed';
import type { Agent, Building, GitCommit, SimulationState } from '../src/simulation/types';

const execFileAsync = promisify(execFile);

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_ROOT, 'state.json');
const WORKSPACES_ROOT = path.join(DATA_ROOT, 'workspaces');

function safeSegment(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) throw new Error('Invalid identifier segment.');
  return cleaned;
}

function getAgentWorkspaceDir(buildingId: string, agentId: string): string {
  const base = path.resolve(WORKSPACES_ROOT);
  const resolved = path.resolve(base, safeSegment(buildingId), safeSegment(agentId));
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Workspace path escaped storage root.');
  }
  return resolved;
}

function resolveFileInsideWorkspace(workspaceDir: string, virtualPath: string): string {
  const safeRel = normalizeWorkspacePath(virtualPath);
  const resolved = path.resolve(workspaceDir, safeRel);
  if (!resolved.startsWith(workspaceDir + path.sep)) {
    throw new Error('File path escaped agent workspace.');
  }
  return resolved;
}

export function loadState(): SimulationState {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });

  if (!fs.existsSync(STATE_FILE)) {
    const seeded = createSeedState();
    saveState(seeded);
    // Initialize workspace files on disk for seeded agents
    for (const b of seeded.buildings) {
      for (const a of b.agents) {
        syncAgentFilesToDisk(b.id, a);
      }
    }
    return seeded;
  }

  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as SimulationState;
    if (!parsed || !Array.isArray(parsed.buildings) || parsed.buildings.length === 0) {
      throw new Error('Corrupt state file');
    }
    return parsed;
  } catch {
    const seeded = createSeedState();
    saveState(seeded);
    return seeded;
  }
}

export function saveState(state: SimulationState): void {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  state.updatedAt = new Date().toISOString();
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

export function resetStateToSeed(): SimulationState {
  const seeded = createSeedState();
  saveState(seeded);
  for (const b of seeded.buildings) {
    for (const a of b.agents) {
      syncAgentFilesToDisk(b.id, a);
    }
  }
  return seeded;
}

export function syncAgentFilesToDisk(buildingId: string, agent: Agent): void {
  const dir = getAgentWorkspaceDir(buildingId, agent.id);
  fs.mkdirSync(dir, { recursive: true });

  // Clean existing tracked non-.git files safely
  const existingEntries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of existingEntries) {
    if (entry.name === '.git') continue;
    fs.rmSync(path.join(dir, entry.name), { recursive: true, force: true });
  }

  for (const file of agent.files) {
    const fullPath = resolveFileInsideWorkspace(dir, file.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, 'utf8');
  }
}

/**
 * Commits an agent's virtual workspace to a real local Git repository via execFile (no shell)
 * AND appends an indexed snapshot commit so UI history diffs render instantly.
 */
export async function commitAgentWorkspace(
  building: Building,
  agent: Agent,
  message: string,
): Promise<GitCommit> {
  syncAgentFilesToDisk(building.id, agent);

  const dir = getAgentWorkspaceDir(building.id, agent.id);
  const lastSnapshot = agent.commits[agent.commits.length - 1]?.snapshot ?? [];
  const prevMap = new Map(lastSnapshot.map((f) => [f.path, f.content]));
  const currMap = new Map(agent.files.map((f) => [f.path, f.content]));
  const changedPaths = Array.from(new Set([...prevMap.keys(), ...currMap.keys()]))
    .filter((p) => prevMap.get(p) !== currMap.get(p))
    .sort();

  let hash = generateCommitHash(building.currentTurn, `${agent.id}:${message}`);
  let realGitCommitted = false;

  try {
    if (!fs.existsSync(path.join(dir, '.git'))) {
      await execFileAsync('git', ['init'], { cwd: dir });
      await execFileAsync('git', ['config', 'user.name', agent.name], { cwd: dir });
      await execFileAsync('git', ['config', 'user.email', agent.email], { cwd: dir });
    }
    await execFileAsync('git', ['add', '-A'], { cwd: dir });
    await execFileAsync(
      'git',
      ['commit', '--allow-empty', '-m', message],
      { cwd: dir },
    );
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd: dir });
    const realHash = stdout.trim();
    if (realHash) {
      hash = realHash;
      realGitCommitted = true;
    }
  } catch {
    // Fallback to indexed snapshot hash if git is unavailable in runtime
    realGitCommitted = false;
  }

  const commit: GitCommit = {
    hash,
    turnNumber: building.currentTurn,
    timestamp: new Date().toISOString(),
    author: agent.name,
    message,
    changedPaths,
    snapshot: agent.files.map((f) => ({ path: f.path, content: f.content })),
    realGitCommitted,
  };

  agent.commits.push(commit);
  agent.pendingFileChanges = false;
  return commit;
}
