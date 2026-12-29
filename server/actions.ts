import {
  buildAgentToolContract,
  canReinviteAgent,
  computeMajorityRequired,
  estimateTokens,
  evaluateKickVote,
  findNextAvailableRoom,
  getOccupancy,
  HUMAN_EMAIL,
  HUMAN_ID,
  HUMAN_NAME,
  normalizeWorkspacePath,
  parseAgentAction,
  runOfflineProgram,
  trimContextWindow,
} from '../src/simulation/engine';
import type {
  Agent,
  Building,
  EmailAttachment,
  EmailMessage,
  HistoryEntry,
  KickVote,
  SimulationState,
  SleepReason,
} from '../src/simulation/types';
import { chatWithOllama, type OllamaChatMessage } from './ollama';
import { commitAgentWorkspace } from './store';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function appendHistory(
  agent: Agent,
  turnNumber: number,
  kind: HistoryEntry['kind'],
  actor: HistoryEntry['actor'],
  summary: string,
  content: string,
  toolName?: string,
): HistoryEntry {
  const entry: HistoryEntry = {
    id: makeId('h'),
    turnNumber,
    timestamp: new Date().toISOString(),
    kind,
    actor,
    summary,
    content,
    toolName,
    tokens: estimateTokens(`${summary}\n${content}`),
  };
  agent.history.push(entry);
  return entry;
}

function resolveRecipient(building: Building, rawTarget: string): { id: string; email: string; name: string } | null {
  const target = rawTarget.trim().toLowerCase();
  if (
    target === HUMAN_ID ||
    target === HUMAN_EMAIL.toLowerCase() ||
    target === 'human' ||
    target === 'operator'
  ) {
    return { id: HUMAN_ID, email: HUMAN_EMAIL, name: HUMAN_NAME };
  }
  const found = building.agents.find(
    (a) =>
      a.id.toLowerCase() === target ||
      a.email.toLowerCase() === target ||
      a.name.toLowerCase() === target,
  );
  if (found) return { id: found.id, email: found.email, name: found.name };
  return null;
}

export function makeEmailSlug(name: string, buildingName: string): string {
  const local = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24) || 'agent';
  const domain = buildingName
    .toLowerCase()
    .split(/\s+/)[0]
    .replace(/[^a-z0-9]/g, '') || 'quarters';
  return `${local}@${domain}.local`;
}

export interface ToolExecutionResult {
  ok: boolean;
  observation: string;
  shouldSleep?: boolean;
  sleepReason?: SleepReason;
  leftBuilding?: boolean;
  data?: unknown;
}

export async function executeAgentTool(
  building: Building,
  agent: Agent,
  tool: string,
  args: Record<string, unknown>,
  actor: 'agent' | 'human_masquerade',
): Promise<ToolExecutionResult> {
  const turn = Math.max(1, building.currentTurn);

  try {
    switch (tool) {
      case 'update_identity': {
        const nextPrompt = String(args.systemPrompt ?? '').trim();
        const reason = String(args.reason ?? 'Identity refined').trim();
        if (!nextPrompt) {
          return { ok: false, observation: 'System prompt cannot be empty.' };
        }
        agent.systemPrompt = nextPrompt;
        const obs = `Core identity prompt updated (${nextPrompt.length} chars). Reason: ${reason}`;
        appendHistory(agent, turn, 'identity_change', actor, 'Updated base system prompt', obs, tool);
        return { ok: true, observation: obs };
      }

      case 'write_note': {
        const title = String(args.title ?? '').trim() || 'Untitled Note';
        const content = String(args.content ?? '').trim();
        if (!content) {
          return { ok: false, observation: 'Note content cannot be empty.' };
        }
        const now = new Date().toISOString();
        const existing = agent.notes.find((n) => n.title.toLowerCase() === title.toLowerCase());
        if (existing) {
          existing.content = content;
          existing.updatedAt = now;
        } else {
          agent.notes.push({
            id: makeId('note'),
            title,
            content,
            createdAt: now,
            updatedAt: now,
          });
        }
        const obs = `Saved personal note "${title}".`;
        appendHistory(agent, turn, 'action', actor, `write_note: ${title}`, content, tool);
        return { ok: true, observation: obs };
      }

      case 'search_notes': {
        const query = String(args.query ?? '').trim().toLowerCase();
        const matches = query
          ? agent.notes.filter(
              (n) =>
                n.title.toLowerCase().includes(query) || n.content.toLowerCase().includes(query),
            )
          : agent.notes;
        const obs = matches.length
          ? matches.map((m) => `• ${m.title}: ${m.content}`).join('\n')
          : `No notes matched "${query}".`;
        appendHistory(agent, turn, 'observation', actor, `search_notes: "${query}"`, obs, tool);
        return { ok: true, observation: obs, data: matches };
      }

      case 'search_history': {
        const query = String(args.query ?? '').trim().toLowerCase();
        if (!query) {
          return { ok: false, observation: 'Provide a search query for full history.' };
        }
        const matches = agent.history
          .filter(
            (e) =>
              e.summary.toLowerCase().includes(query) || e.content.toLowerCase().includes(query),
          )
          .slice(-12);
        const obs = matches.length
          ? matches
              .map((m) => `[Turn ${m.turnNumber} · ${m.kind}] ${m.summary}: ${m.content.slice(0, 180)}`)
              .join('\n')
          : `No archived history entries matched "${query}".`;
        appendHistory(agent, turn, 'observation', actor, `search_history: "${query}"`, obs, tool);
        return { ok: true, observation: obs, data: matches };
      }

      case 'write_file': {
        const relPath = normalizeWorkspacePath(String(args.path ?? ''));
        const content = String(args.content ?? '');
        const now = new Date().toISOString();
        const existing = agent.files.find((f) => f.path === relPath);
        if (existing) {
          existing.content = content;
          existing.updatedAt = now;
        } else {
          agent.files.push({ path: relPath, content, updatedAt: now });
        }
        agent.pendingFileChanges = true;
        const obs = `Wrote ${content.length} bytes to ${relPath} (staged for end-of-turn git commit).`;
        appendHistory(agent, turn, 'action', actor, `write_file: ${relPath}`, obs, tool);
        return { ok: true, observation: obs };
      }

      case 'read_file': {
        const relPath = normalizeWorkspacePath(String(args.path ?? ''));
        const file = agent.files.find((f) => f.path === relPath);
        if (!file) {
          return { ok: false, observation: `File "${relPath}" not found in workspace.` };
        }
        const obs = `=== ${relPath} ===\n${file.content}`;
        appendHistory(agent, turn, 'observation', actor, `read_file: ${relPath}`, obs, tool);
        return { ok: true, observation: obs, data: file };
      }

      case 'list_files': {
        const obs = agent.files.length
          ? agent.files.map((f) => `${f.path} (${f.content.length} bytes)`).join('\n')
          : 'Workspace is empty.';
        appendHistory(agent, turn, 'observation', actor, 'list_files', obs, tool);
        return { ok: true, observation: obs, data: agent.files.map((f) => f.path) };
      }

      case 'delete_file': {
        const relPath = normalizeWorkspacePath(String(args.path ?? ''));
        const beforeLen = agent.files.length;
        agent.files = agent.files.filter((f) => f.path !== relPath);
        if (agent.files.length === beforeLen) {
          return { ok: false, observation: `File "${relPath}" not found.` };
        }
        agent.pendingFileChanges = true;
        const obs = `Deleted ${relPath} from workspace.`;
        appendHistory(agent, turn, 'action', actor, `delete_file: ${relPath}`, obs, tool);
        return { ok: true, observation: obs };
      }

      case 'list_contacts':
      case 'search_contacts': {
        const query = String(args.query ?? '').trim().toLowerCase();
        const directory = [
          {
            id: HUMAN_ID,
            name: HUMAN_NAME,
            role: 'Building Operator',
            email: HUMAN_EMAIL,
            status: 'active',
          },
          ...building.agents
            .filter((a) => a.id !== agent.id)
            .map((a) => ({
              id: a.id,
              name: a.name,
              role: a.role,
              email: a.email,
              status: a.status,
            })),
        ];

        const noteMap = new Map(agent.contactNotes.map((cn) => [cn.contactId, cn.note]));
        const enriched = directory
          .map((c) => ({ ...c, note: noteMap.get(c.id) ?? '' }))
          .filter(
            (c) =>
              !query ||
              c.name.toLowerCase().includes(query) ||
              c.role.toLowerCase().includes(query) ||
              c.email.toLowerCase().includes(query) ||
              c.note.toLowerCase().includes(query),
          );

        const obs = enriched.length
          ? enriched
              .map(
                (c) =>
                  `${c.name} (${c.role}) <${c.email}> [${c.status}]${c.note ? ` — Note: ${c.note}` : ''}`,
              )
              .join('\n')
          : 'No matching contacts found.';
        appendHistory(agent, turn, 'observation', actor, `${tool}${query ? `: "${query}"` : ''}`, obs, tool);
        return { ok: true, observation: obs, data: enriched };
      }

      case 'set_contact_note': {
        const contactId = String(args.contactId ?? '').trim();
        const note = String(args.note ?? '').trim();
        const target =
          contactId === HUMAN_ID
            ? { id: HUMAN_ID, name: HUMAN_NAME }
            : building.agents.find((a) => a.id === contactId || a.email === contactId);
        if (!target) {
          return { ok: false, observation: `Contact "${contactId}" not found.` };
        }
        const now = new Date().toISOString();
        const existing = agent.contactNotes.find((cn) => cn.contactId === target.id);
        if (existing) {
          existing.note = note;
          existing.updatedAt = now;
        } else {
          agent.contactNotes.push({ contactId: target.id, note, updatedAt: now });
        }
        const obs = `Updated private contact note for ${target.name}.`;
        appendHistory(agent, turn, 'action', actor, `set_contact_note: ${target.name}`, note || '(cleared)', tool);
        return { ok: true, observation: obs };
      }

      case 'check_inbox': {
        const inbox = building.emails
          .filter((e) => e.toIds.includes(agent.id))
          .slice(-15)
          .reverse();
        for (const msg of inbox) {
          if (!msg.readBy.includes(agent.id)) msg.readBy.push(agent.id);
        }
        const obs = inbox.length
          ? inbox
              .map((m) => {
                const attText = m.attachments.length
                  ? ` | Attachments: ${m.attachments.map((a) => `${a.filename} (id:${a.id})`).join(', ')}`
                  : '';
                return `[${m.id}] From: ${m.fromName} <${m.fromEmail}>\nSubject: ${m.subject}${attText}\n${m.body}`;
              })
              .join('\n\n---\n\n')
          : 'Inbox is empty.';
        appendHistory(agent, turn, 'observation', actor, `check_inbox (${inbox.length} msgs)`, obs, tool);
        return { ok: true, observation: obs, data: inbox };
      }

      case 'send_email': {
        const rawTo = Array.isArray(args.to)
          ? args.to.map(String)
          : typeof args.to === 'string'
            ? args.to.split(',').map((s) => s.trim()).filter(Boolean)
            : [];
        const subject = String(args.subject ?? '').trim();
        const body = String(args.body ?? '').trim();
        const rawAttachments = Array.isArray(args.attachments) ? args.attachments.map(String) : [];

        if (rawTo.length === 0) return { ok: false, observation: 'At least one recipient is required.' };
        if (!subject) return { ok: false, observation: 'Email subject is required.' };
        if (!body) return { ok: false, observation: 'Email body is required.' };

        const recipients = rawTo
          .map((t) => resolveRecipient(building, t))
          .filter((r): r is NonNullable<typeof r> => r !== null);
        if (recipients.length === 0) {
          return { ok: false, observation: `Could not resolve recipients: ${rawTo.join(', ')}` };
        }

        const attachments: EmailAttachment[] = [];
        for (const attPath of rawAttachments) {
          const safePath = normalizeWorkspacePath(attPath);
          const file = agent.files.find((f) => f.path === safePath);
          if (!file) {
            return { ok: false, observation: `Attachment file "${safePath}" not found in sender workspace.` };
          }
          const filename = safePath.split('/').pop() || safePath;
          attachments.push({
            id: makeId('att'),
            filename,
            sourcePath: safePath,
            content: file.content,
            sizeBytes: Buffer.byteLength(file.content, 'utf8'),
          });
        }

        const email: EmailMessage = {
          id: makeId('mail'),
          buildingId: building.id,
          fromId: agent.id,
          fromName: agent.name,
          fromEmail: agent.email,
          toIds: recipients.map((r) => r.id),
          toEmails: recipients.map((r) => r.email),
          subject,
          body,
          attachments,
          timestamp: new Date().toISOString(),
          readBy: [agent.id],
          downloadedBy: {},
        };
        building.emails.push(email);

        // Log incoming email marker to recipients' full history
        for (const r of recipients) {
          if (r.id === HUMAN_ID) continue;
          const recAgent = building.agents.find((a) => a.id === r.id);
          if (recAgent) {
            appendHistory(
              recAgent,
              turn,
              'email_in',
              'system',
              `Email from ${agent.name}: ${subject}`,
              `${body}${attachments.length ? `\n\nAttachments: ${attachments.map((a) => a.filename).join(', ')}` : ''}`,
            );
          }
        }

        const obs = `Sent email "${subject}" to ${recipients.map((r) => r.email).join(', ')}${
          attachments.length ? ` with ${attachments.length} attachment(s)` : ''
        }.`;
        appendHistory(agent, turn, 'email_out', actor, `send_email: ${subject}`, obs, tool);
        return { ok: true, observation: obs, data: email };
      }

      case 'download_attachment': {
        const emailId = String(args.emailId ?? '').trim();
        const attachmentId = String(args.attachmentId ?? '').trim();
        const email = building.emails.find((e) => e.id === emailId);
        if (!email) return { ok: false, observation: 'Email not found.' };
        if (!email.toIds.includes(agent.id) && email.fromId !== agent.id) {
          return { ok: false, observation: 'Access denied: you are not a recipient of this email.' };
        }
        const att = email.attachments.find(
          (a) => a.id === attachmentId || a.filename === attachmentId,
        );
        if (!att) return { ok: false, observation: 'Attachment not found on email.' };

        const destPath = normalizeWorkspacePath(
          String(args.destPath ?? `downloads/${att.filename}`).trim(),
        );
        const now = new Date().toISOString();
        const existing = agent.files.find((f) => f.path === destPath);
        if (existing) {
          existing.content = att.content;
          existing.updatedAt = now;
        } else {
          agent.files.push({ path: destPath, content: att.content, updatedAt: now });
        }
        agent.pendingFileChanges = true;
        email.downloadedBy[agent.id] = Array.from(
          new Set([...(email.downloadedBy[agent.id] ?? []), att.id]),
        );

        const obs = `Downloaded attachment "${att.filename}" into workspace at ${destPath}.`;
        appendHistory(agent, turn, 'action', actor, `download_attachment: ${destPath}`, obs, tool);
        return { ok: true, observation: obs, data: { path: destPath } };
      }

      case 'run_program': {
        const programId = String(args.programId ?? '').trim();
        const action = String(args.action ?? 'list').trim();
        const query = String(args.query ?? '').trim();
        const program = building.programs.find(
          (p) => p.id === programId || p.name.toLowerCase() === programId.toLowerCase(),
        );
        if (!program) {
          return { ok: false, observation: `Program "${programId}" not installed in this building.` };
        }
        const result = runOfflineProgram(program, action, query);
        appendHistory(
          agent,
          turn,
          'observation',
          actor,
          `run_program: ${program.name} (${action})`,
          result.output,
          tool,
        );
        return { ok: result.ok, observation: result.output, data: result.data };
      }

      case 'invite_agent': {
        const occ = getOccupancy(building);
        if (occ.isFull) {
          return {
            ok: false,
            observation: `Cannot invite agent: building is at full capacity (${occ.occupied}/${occ.maxRooms} rooms).`,
          };
        }
        const name = String(args.name ?? '').trim();
        const role = String(args.role ?? 'Specialist').trim();
        const systemPrompt = String(args.systemPrompt ?? '').trim();
        if (!name || !systemPrompt) {
          return { ok: false, observation: 'Both name and base systemPrompt are required to invite an agent.' };
        }
        const roomNumber = findNextAvailableRoom(building);
        if (roomNumber === null) {
          return { ok: false, observation: 'No vacant rooms available.' };
        }

        const newAgent: Agent = {
          id: makeId('agent'),
          buildingId: building.id,
          name,
          role,
          email: makeEmailSlug(name, building.name),
          roomNumber,
          status: 'active',
          systemPrompt,
          createdBy: agent.name,
          createdAt: new Date().toISOString(),
          lastTurnNumber: 0,
          lastSleepReason: 'none',
          totalTurns: 0,
          history: [
            {
              id: makeId('h'),
              turnNumber: turn,
              timestamp: new Date().toISOString(),
              kind: 'system',
              actor: 'system',
              summary: `Invited to Room #${roomNumber}`,
              content: `Invited by ${agent.name} to occupy Room #${roomNumber}.`,
              tokens: 14,
            },
          ],
          notes: [],
          contactNotes: [],
          files: [],
          commits: [],
          pendingFileChanges: false,
        };
        building.agents.push(newAgent);
        const obs = `Invited ${newAgent.name} (${newAgent.email}) into Room #${roomNumber}.`;
        appendHistory(agent, turn, 'action', actor, `invite_agent: ${newAgent.name}`, obs, tool);
        return { ok: true, observation: obs, data: newAgent };
      }

      case 'reinvite_agent': {
        const targetId = String(args.agentId ?? '').trim();
        const target = building.agents.find(
          (a) => a.id === targetId || a.email === targetId || a.name.toLowerCase() === targetId.toLowerCase(),
        );
        if (!target) return { ok: false, observation: `Agent "${targetId}" not found.` };
        const check = canReinviteAgent(target, building);
        if (!check.allowed) {
          return { ok: false, observation: check.reason || 'Cannot re-invite agent.' };
        }
        const roomNumber = findNextAvailableRoom(building)!;
        target.status = 'active';
        target.roomNumber = roomNumber;
        target.leftReason = undefined;
        appendHistory(
          target,
          turn,
          'system',
          'system',
          `Re-invited to Room #${roomNumber}`,
          `${agent.name} re-invited ${target.name}. Message: ${String(args.message ?? 'Welcome back.')}`,
        );
        const obs = `Re-invited ${target.name} into Room #${roomNumber}.`;
        appendHistory(agent, turn, 'action', actor, `reinvite_agent: ${target.name}`, obs, tool);
        return { ok: true, observation: obs, data: target };
      }

      case 'call_kick_vote': {
        const targetId = String(args.targetAgentId ?? '').trim();
        const reason = String(args.reason ?? '').trim();
        const target = building.agents.find(
          (a) =>
            (a.id === targetId || a.name.toLowerCase() === targetId.toLowerCase()) &&
            a.status === 'active',
        );
        if (!target) return { ok: false, observation: 'Active target agent not found.' };
        if (target.id === agent.id) return { ok: false, observation: 'Cannot call a kick vote against yourself.' };
        if (!reason) return { ok: false, observation: 'Reason is required to call a kick vote.' };

        const existingOpen = building.votes.find(
          (v) => v.targetAgentId === target.id && v.status === 'open',
        );
        if (existingOpen) {
          return { ok: false, observation: `An open vote against ${target.name} already exists.` };
        }

        const eligibleCount = building.agents.filter((a) => a.status === 'active').length;
        const vote: KickVote = {
          id: makeId('vote'),
          buildingId: building.id,
          targetAgentId: target.id,
          targetAgentName: target.name,
          initiatedById: agent.id,
          initiatedByName: agent.name,
          reason,
          status: 'open',
          eligibleVoterCount: eligibleCount,
          majorityRequired: computeMajorityRequired(eligibleCount),
          ballots: [
            {
              voterId: agent.id,
              voterName: agent.name,
              decision: 'yes',
              comment: reason,
              timestamp: new Date().toISOString(),
            },
          ],
          createdAt: new Date().toISOString(),
        };
        const evalResult = evaluateKickVote(vote);
        if (evalResult.nextStatus === 'passed') {
          vote.status = 'passed';
          vote.resolvedAt = new Date().toISOString();
          target.status = 'fired';
          target.roomNumber = 0;
          target.firedReason = reason;
          if (building.awakeAgentId === target.id) building.awakeAgentId = null;
        }
        building.votes.push(vote);
        const obs = `Opened kick vote against ${target.name} (${vote.ballots.length}/${vote.majorityRequired} yes required).`;
        appendHistory(agent, turn, 'action', actor, `call_kick_vote: ${target.name}`, obs, tool);
        return { ok: true, observation: obs, data: vote };
      }

      case 'cast_vote': {
        const voteId = String(args.voteId ?? '').trim();
        const decision = args.decision === 'yes' ? 'yes' : args.decision === 'no' ? 'no' : null;
        const comment = String(args.comment ?? '').trim();
        if (!decision) return { ok: false, observation: 'Vote decision must be "yes" or "no".' };

        const vote = building.votes.find((v) => v.id === voteId && v.status === 'open');
        if (!vote) return { ok: false, observation: 'Open vote not found.' };

        const prior = vote.ballots.find((b) => b.voterId === agent.id);
        if (prior) {
          prior.decision = decision;
          prior.comment = comment;
          prior.timestamp = new Date().toISOString();
        } else {
          vote.ballots.push({
            voterId: agent.id,
            voterName: agent.name,
            decision,
            comment,
            timestamp: new Date().toISOString(),
          });
        }

        const evaluated = evaluateKickVote(vote);
        vote.status = evaluated.nextStatus;
        if (vote.status === 'passed') {
          vote.resolvedAt = new Date().toISOString();
          const target = building.agents.find((a) => a.id === vote.targetAgentId);
          if (target) {
            target.status = 'fired';
            target.roomNumber = 0;
            target.firedReason = vote.reason;
            if (building.awakeAgentId === target.id) building.awakeAgentId = null;
            appendHistory(
              target,
              turn,
              'system',
              'system',
              'Removed by majority vote',
              `Permanently fired from ${building.name} by majority vote (${evaluated.yesCount}/${vote.eligibleVoterCount}). Cannot be re-invited.`,
            );
          }
        } else if (vote.status === 'rejected') {
          vote.resolvedAt = new Date().toISOString();
        }

        const obs = `Cast "${decision}" on vote against ${vote.targetAgentName}. Status: ${vote.status}.`;
        appendHistory(agent, turn, 'action', actor, `cast_vote: ${decision}`, obs, tool);
        return { ok: true, observation: obs, data: vote };
      }

      case 'sleep': {
        const summary = String(args.summary ?? 'Yielding turn gracefully').trim();
        agent.lastSleepReason = 'graceful';
        agent.lastTurnNumber = building.currentTurn;
        agent.lastTurnAt = new Date().toISOString();
        if (building.awakeAgentId === agent.id) {
          building.awakeAgentId = null;
          building.awakeStartedAt = null;
          building.awakeExpiresAt = null;
        }
        const obs = `Slept gracefully (${summary}). Recency penalty will be halved on next die roll.`;
        appendHistory(agent, turn, 'speech', actor, 'Slept gracefully', obs, tool);
        await commitAgentWorkspace(
          building,
          agent,
          `End of turn ${turn}: ${agent.name} slept gracefully — ${summary.slice(0, 72)}`,
        );
        return { ok: true, observation: obs, shouldSleep: true, sleepReason: 'graceful' };
      }

      case 'leave_building': {
        const reason = String(args.reason ?? 'Stepped away voluntarily').trim();
        agent.status = 'left';
        agent.roomNumber = 0;
        agent.leftReason = reason;
        agent.lastSleepReason = 'graceful';
        if (building.awakeAgentId === agent.id) {
          building.awakeAgentId = null;
          building.awakeStartedAt = null;
          building.awakeExpiresAt = null;
        }
        const obs = `Left ${building.name} voluntarily (${reason}). Eligible to be re-invited later.`;
        appendHistory(agent, turn, 'system', actor, 'Left building voluntarily', obs, tool);
        await commitAgentWorkspace(
          building,
          agent,
          `End of turn ${turn}: ${agent.name} left building — ${reason.slice(0, 72)}`,
        );
        return { ok: true, observation: obs, shouldSleep: true, leftBuilding: true };
      }

      default:
        return { ok: false, observation: `Unknown tool "${tool}".` };
    }
  } catch (err) {
    return { ok: false, observation: err instanceof Error ? err.message : 'Tool execution error.' };
  }
}

/**
 * Runs an autonomous Ollama turn for the currently awake agent, respecting:
 * - Pinned base system prompt + rolling oldest-history eviction
 * - Strict wall-time abort controller (forces silent sleep with full penalty!)
 * - Automatic git commit at the end of every turn
 */
export async function runAutonomousOllamaTurn(
  state: SimulationState,
  building: Building,
  agent: Agent,
  pauseSignal?: AbortSignal,
): Promise<{ ok: boolean; sleptReason: SleepReason; error?: string; stepsRun: number; paused?: boolean }> {
  const wallMs = Math.max(5, building.config.wallTimeSeconds || 60) * 1000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), wallMs);
  const onPauseAbort = () => controller.abort();
  if (pauseSignal) {
    if (pauseSignal.aborted) {
      clearTimeout(timer);
      return { ok: true, sleptReason: 'none', stepsRun: 0, paused: true };
    }
    pauseSignal.addEventListener('abort', onPauseAbort, { once: true });
  }
  const maxSteps = 3;
  let stepsRun = 0;
  let sleptReason: SleepReason = 'graceful';

  try {
    const model = agent.modelOverride?.trim() || building.config.defaultModel || state.ollama.defaultModel;

    for (let step = 0; step < maxSteps; step += 1) {
      if (pauseSignal?.aborted || state.paused) {
        return { ok: true, sleptReason: 'none', stepsRun, paused: true };
      }
      if (controller.signal.aborted) {
        throw new Error('WALL_TIME_EXCEEDED');
      }

      const systemContent = buildAgentToolContract(agent, building);
      const context = trimContextWindow(
        systemContent,
        agent.history,
        building.config.contextTokenBudget,
      );

      const messages: OllamaChatMessage[] = [
        { role: 'system', content: systemContent },
        ...context.inContext.map((entry) => ({
          role: (entry.kind === 'thought' || entry.kind === 'speech' || entry.kind === 'action'
            ? 'assistant'
            : 'user') as 'assistant' | 'user',
          content: `[Turn ${entry.turnNumber} · ${entry.kind}] ${entry.summary}\n${entry.content}`,
        })),
        {
          role: 'user',
          content: `It is Turn ${building.currentTurn}, Step ${step + 1}/${maxSteps}. Choose your next single JSON action.`,
        },
      ];

      const reply = await chatWithOllama(state.ollama, model, messages, controller.signal);
      stepsRun += 1;

      if (pauseSignal?.aborted || state.paused) {
        appendHistory(
          agent,
          building.currentTurn,
          'system',
          'system',
          'System paused',
          'Autonomous turn paused by operator mid-turn; remaining wall-time preserved.',
        );
        return { ok: true, sleptReason: 'none', stepsRun, paused: true };
      }

      const parsed = parseAgentAction(reply.content);
      if (parsed.thought) {
        appendHistory(agent, building.currentTurn, 'thought', 'agent', 'Internal reasoning', parsed.thought);
      }
      if (parsed.speech) {
        appendHistory(agent, building.currentTurn, 'speech', 'agent', 'Status update', parsed.speech);
      }

      const toolResult = await executeAgentTool(building, agent, parsed.tool, parsed.args, 'agent');
      if (toolResult.shouldSleep || toolResult.leftBuilding) {
        return { ok: true, sleptReason: toolResult.sleepReason ?? 'graceful', stepsRun };
      }

      if (!toolResult.ok) {
        appendHistory(
          agent,
          building.currentTurn,
          'observation',
          'system',
          `Tool error (${parsed.tool})`,
          toolResult.observation,
          parsed.tool,
        );
      }
    }

    // End of max steps reached cleanly
    agent.lastSleepReason = 'graceful';
    agent.lastTurnNumber = building.currentTurn;
    agent.lastTurnAt = new Date().toISOString();
    building.awakeAgentId = null;
    building.awakeStartedAt = null;
    building.awakeExpiresAt = null;
    building.awakeRemainingMs = null;
    await commitAgentWorkspace(
      building,
      agent,
      `End of turn ${building.currentTurn}: ${agent.name} completed ${stepsRun} step(s)`,
    );
    return { ok: true, sleptReason, stepsRun };
  } catch (err) {
    if (pauseSignal?.aborted || state.paused) {
      appendHistory(
        agent,
        building.currentTurn,
        'system',
        'system',
        'System paused',
        'Autonomous turn interrupted because the operator paused the system. Remaining wall-time preserved.',
      );
      return { ok: true, sleptReason: 'none', stepsRun, paused: true };
    }

    const isTimeout = err instanceof Error && err.message === 'WALL_TIME_EXCEEDED';
    if (isTimeout) {
      sleptReason = 'timeout';
      agent.lastSleepReason = 'timeout';
      agent.lastTurnNumber = building.currentTurn;
      agent.lastTurnAt = new Date().toISOString();
      building.awakeAgentId = null;
      building.awakeStartedAt = null;
      building.awakeExpiresAt = null;
      building.awakeRemainingMs = null;
      appendHistory(
        agent,
        building.currentTurn,
        'system',
        'system',
        'Forced asleep (wall-time exceeded)',
        `Wall-time limit (${building.config.wallTimeSeconds}s) expired silently. Full recency penalty applied.`,
      );
      await commitAgentWorkspace(
        building,
        agent,
        `End of turn ${building.currentTurn}: ${agent.name} forced asleep (wall-time limit)`,
      );
      return { ok: true, sleptReason: 'timeout', stepsRun };
    }

    return {
      ok: false,
      sleptReason: 'none',
      stepsRun,
      error: err instanceof Error ? err.message : 'Ollama turn execution failed.',
    };
  } finally {
    clearTimeout(timer);
    if (pauseSignal) {
      pauseSignal.removeEventListener('abort', onPauseAbort);
    }
  }
}
