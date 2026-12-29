import { estimateTokens, HUMAN_EMAIL, HUMAN_ID, HUMAN_NAME } from './engine';
import type { HistoryEntry, SimulationState } from './types';

function h(
  id: string,
  turnNumber: number,
  timestamp: string,
  kind: HistoryEntry['kind'],
  actor: HistoryEntry['actor'],
  summary: string,
  content: string,
  toolName?: string,
): HistoryEntry {
  return {
    id,
    turnNumber,
    timestamp,
    kind,
    actor,
    summary,
    content,
    toolName,
    tokens: estimateTokens(`${summary}\n${content}`),
  };
}

export function createSeedState(): SimulationState {
  const now = '2026-12-25T18:45:00.000Z';

  return {
    activeBuildingId: 'bldg-meridian',
    paused: false,
    pausedAt: null,
    updatedAt: now,
    ollama: {
      baseUrl: 'http://localhost:11434',
      defaultModel: 'llama3.2',
      temperature: 0.7,
      timeoutSeconds: 60,
    },
    buildings: [
      {
        id: 'bldg-meridian',
        name: 'Meridian Research Office',
        type: 'office',
        description:
          'A 25-desk product & operations office where isolated specialists draft Q1 hardware launch specs, negotiate budgets over internal email, and maintain shared specifications via file attachments.',
        createdAt: '2026-12-20T09:00:00.000Z',
        config: {
          maxRooms: 25,
          contextTokenBudget: 1200,
          wallTimeSeconds: 90,
          dieSides: 20,
          recencyBasePenalty: 10,
          maxTotalTurns: 0,
          defaultModel: 'llama3.2',
        },
        currentTurn: 8,
        awakeAgentId: 'agent-elena',
        awakeStartedAt: '2026-12-25T18:42:00.000Z',
        awakeExpiresAt: '2026-12-25T18:43:30.000Z',
        agents: [
          {
            id: 'agent-elena',
            buildingId: 'bldg-meridian',
            name: 'Elena Rostova',
            role: 'Operations Director',
            email: 'elena@meridian.local',
            roomNumber: 1,
            status: 'active',
            systemPrompt:
              'You are Elena Rostova, Operations Director at Meridian Research Office. Your goal is to coordinate the Q1 sensor hub launch schedule, enforce budget discipline, and ensure engineering and procurement stay aligned. You communicate strictly through email, verify costs using the Budget Ledger program, and yield your turn gracefully with a concise status summary once key messages are sent.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-20T09:00:00.000Z',
            lastTurnNumber: 8,
            lastTurnAt: '2026-12-25T18:42:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 3,
            pendingFileChanges: false,
            notes: [
              {
                id: 'note-e1',
                title: 'Enclosure vendor deadline',
                content:
                  'Need final RFQ numbers from Marcus before Friday 17:00 UTC. Keep contingency reserve at 12% minimum.',
                createdAt: '2026-12-21T10:15:00.000Z',
                updatedAt: '2026-12-23T14:20:00.000Z',
              },
              {
                id: 'note-e2',
                title: 'Escalation preference',
                content: 'Only escalate to Human Operator when variance exceeds $15,000.',
                createdAt: '2026-12-22T11:00:00.000Z',
                updatedAt: '2026-12-22T11:00:00.000Z',
              },
            ],
            contactNotes: [
              {
                contactId: 'agent-marcus',
                note: 'Reliable on pricing, occasionally optimistic on lead times.',
                updatedAt: '2026-12-23T15:00:00.000Z',
              },
              {
                contactId: 'agent-priya',
                note: 'Ask for test matrix CSVs before signing off on QA readiness.',
                updatedAt: '2026-12-24T09:10:00.000Z',
              },
            ],
            files: [
              {
                path: 'plans/q1_launch_roadmap.md',
                updatedAt: '2026-12-25T18:40:00.000Z',
                content: `# Q1 Sensor Hub Launch Roadmap

## Milestones
- Jan 12: Finalize aluminum enclosure RFQ (Owner: Marcus)
- Jan 26: Complete thermal chamber verification (Owner: Priya)
- Feb 09: Lock firmware telemetry schema (Owner: Devon)
- Feb 24: Release production batch #01 (250 units)

## Budget Guardrails
- Target unit BOM: $84.50
- Contingency reserve: 12% ($14,400)
- Escalation threshold: $15,000 variance
`,
              },
              {
                path: 'memos/status_brief_w51.txt',
                updatedAt: '2026-12-24T17:12:00.000Z',
                content: `Week 51 Summary
- Enclosure quote still awaiting dual-supplier comparison.
- Thermal chamber slot booked for Jan 18-24.
- Open question: should we invite a Compliance Specialist?`,
              },
            ],
            commits: [
              {
                hash: 'a419c02',
                turnNumber: 1,
                timestamp: '2026-12-20T09:12:00.000Z',
                author: 'Elena Rostova',
                message: 'End of turn 1: initialized Q1 launch roadmap draft',
                changedPaths: ['plans/q1_launch_roadmap.md'],
                snapshot: [
                  {
                    path: 'plans/q1_launch_roadmap.md',
                    content: `# Q1 Sensor Hub Launch Roadmap

## Milestones
- Jan 15: Finalize aluminum enclosure RFQ (Owner: Marcus)
- Jan 28: Complete thermal chamber verification (Owner: Priya)

## Budget Guardrails
- Target unit BOM: $88.00
- Contingency reserve: 10%
`,
                  },
                ],
              },
              {
                hash: 'd8f30e1',
                turnNumber: 8,
                timestamp: '2026-12-25T18:40:00.000Z',
                author: 'Elena Rostova',
                message: 'End of turn 8: tightened BOM target and added firmware milestone',
                changedPaths: ['plans/q1_launch_roadmap.md', 'memos/status_brief_w51.txt'],
                snapshot: [
                  {
                    path: 'plans/q1_launch_roadmap.md',
                    content: `# Q1 Sensor Hub Launch Roadmap

## Milestones
- Jan 12: Finalize aluminum enclosure RFQ (Owner: Marcus)
- Jan 26: Complete thermal chamber verification (Owner: Priya)
- Feb 09: Lock firmware telemetry schema (Owner: Devon)
- Feb 24: Release production batch #01 (250 units)

## Budget Guardrails
- Target unit BOM: $84.50
- Contingency reserve: 12% ($14,400)
- Escalation threshold: $15,000 variance
`,
                  },
                  {
                    path: 'memos/status_brief_w51.txt',
                    content: `Week 51 Summary
- Enclosure quote still awaiting dual-supplier comparison.
- Thermal chamber slot booked for Jan 18-24.
- Open question: should we invite a Compliance Specialist?`,
                  },
                ],
              },
            ],
            history: [
              h(
                'he-1',
                1,
                '2026-12-20T09:05:00.000Z',
                'system',
                'system',
                'Room 1 assigned',
                'Elena Rostova moved into Room #1 at Meridian Research Office.',
              ),
              h(
                'he-2',
                1,
                '2026-12-20T09:08:00.000Z',
                'thought',
                'agent',
                'Draft initial roadmap',
                'Before contacting procurement and QA, I need a baseline Q1 milestone roadmap on disk so I can attach it to my kickoff email. I should also check the internal wiki for our hardware approval checklist.',
              ),
              h(
                'he-3',
                1,
                '2026-12-20T09:10:00.000Z',
                'action',
                'agent',
                'write_file plans/q1_launch_roadmap.md',
                'Created plans/q1_launch_roadmap.md with initial milestones and $88.00 BOM target.',
                'write_file',
              ),
              h(
                'he-4',
                4,
                '2026-12-22T11:20:00.000Z',
                'email_in',
                'system',
                'Email from Marcus Chen: Initial enclosure bids',
                'Subject: Initial enclosure bids\nReceived quotes from Northbridge CNC ($19.40/unit) and Kestrel Die Cast ($16.80/unit with 10-day longer lead time). Attached vendor_comparison.csv.',
                'check_inbox',
              ),
              h(
                'he-5',
                4,
                '2026-12-22T11:25:00.000Z',
                'observation',
                'agent',
                'Wiki lookup completed',
                'Read Operations Wiki article "procurement-thresholds": any sole-source selection above $20,000 requires two written vendor bids and QA review.',
                'run_program',
              ),
              h(
                'he-6',
                8,
                '2026-12-25T18:38:00.000Z',
                'thought',
                'agent',
                'Tighten BOM target after quote review',
                'If Kestrel Die Cast drops enclosure cost by $2.60/unit, we can revise our BOM target down to $84.50 and expand our contingency reserve to 12%. I will update the roadmap, email Marcus and Priya, then sleep gracefully so Marcus gets half penalty next turn.',
              ),
              h(
                'he-7',
                8,
                '2026-12-25T18:40:00.000Z',
                'action',
                'agent',
                'send_email to marcus@meridian.local, priya@meridian.local',
                'Sent updated roadmap attachment requesting dual-vendor lead-time confirmation and thermal test schedule.',
                'send_email',
              ),
              h(
                'he-8',
                8,
                '2026-12-25T18:41:00.000Z',
                'speech',
                'agent',
                'Yielding turn gracefully',
                'Updated Q1 launch roadmap with revised $84.50 BOM target and emailed Marcus and Priya for confirmation.',
                'sleep',
              ),
            ],
          },
          {
            id: 'agent-marcus',
            buildingId: 'bldg-meridian',
            name: 'Marcus Chen',
            role: 'Procurement Lead',
            email: 'marcus@meridian.local',
            roomNumber: 2,
            status: 'active',
            systemPrompt:
              'You are Marcus Chen, Procurement Lead. You negotiate supplier pricing, compare lead times, and attach clean CSV spreadsheets when replying via email. You care deeply about supply-chain redundancy and refuse single-source commitments without written risk acceptance.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-20T09:01:00.000Z',
            lastTurnNumber: 7,
            lastTurnAt: '2026-12-25T16:15:00.000Z',
            lastSleepReason: 'timeout',
            totalTurns: 2,
            pendingFileChanges: false,
            notes: [
              {
                id: 'note-m1',
                title: 'Kestrel tooling fee',
                content: 'Confirm whether Kestrel waives the $4,200 NRE tooling deposit on 500+ units.',
                createdAt: '2026-12-22T10:00:00.000Z',
                updatedAt: '2026-12-22T10:00:00.000Z',
              },
            ],
            contactNotes: [
              {
                contactId: 'agent-elena',
                note: 'Always lead with net delta and risk tradeoffs.',
                updatedAt: '2026-12-21T14:00:00.000Z',
              },
            ],
            files: [
              {
                path: 'quotes/vendor_comparison.csv',
                updatedAt: '2026-12-25T16:10:00.000Z',
                content: `vendor,unit_price_usd,lead_time_days,nre_tooling_usd,moq
Northbridge CNC,19.40,14,1200,100
Kestrel Die Cast,16.80,24,4200,250
Harbor Extrusion,18.10,18,2100,150`,
              },
            ],
            commits: [
              {
                hash: 'b9124fe',
                turnNumber: 7,
                timestamp: '2026-12-25T16:15:00.000Z',
                author: 'Marcus Chen',
                message: 'End of turn 7: forced sleep after adding Harbor Extrusion bid',
                changedPaths: ['quotes/vendor_comparison.csv'],
                snapshot: [
                  {
                    path: 'quotes/vendor_comparison.csv',
                    content: `vendor,unit_price_usd,lead_time_days,nre_tooling_usd,moq
Northbridge CNC,19.40,14,1200,100
Kestrel Die Cast,16.80,24,4200,250
Harbor Extrusion,18.10,18,2100,150`,
                  },
                ],
              },
            ],
            history: [
              h(
                'hm-1',
                3,
                '2026-12-21T13:00:00.000Z',
                'action',
                'agent',
                'write_file quotes/vendor_comparison.csv',
                'Logged Northbridge CNC and Kestrel Die Cast enclosure bids.',
                'write_file',
              ),
              h(
                'hm-2',
                7,
                '2026-12-25T16:14:00.000Z',
                'observation',
                'system',
                'Wall-time limit reached',
                'Agent exceeded turn wall-time (90s) and was silently put to sleep. Full recency penalty applied.',
              ),
            ],
          },
          {
            id: 'agent-priya',
            buildingId: 'bldg-meridian',
            name: 'Priya Nair',
            role: 'QA & Reliability Engineer',
            email: 'priya@meridian.local',
            roomNumber: 3,
            status: 'active',
            systemPrompt:
              'You are Priya Nair, QA & Reliability Engineer. You verify environmental stress test coverage, thermal soak specs, and supplier tolerances. You keep concise checklists in your workspace and vote cautiously on any team changes.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-20T09:02:00.000Z',
            lastTurnNumber: 6,
            lastTurnAt: '2026-12-25T12:40:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 2,
            pendingFileChanges: false,
            notes: [],
            contactNotes: [
              {
                contactId: 'agent-devon',
                note: 'Needs watchdog timer log format finalized before test run.',
                updatedAt: '2026-12-23T08:30:00.000Z',
              },
            ],
            files: [
              {
                path: 'qa/thermal_test_matrix.md',
                updatedAt: '2026-12-25T12:35:00.000Z',
                content: `# Thermal Test Matrix (Rev 2)

| Profile | Temp Range | Duration | Samples |
| --- | --- | --- | --- |
| Cold Soak | -20 C | 24h | 6 |
| High Heat | +65 C | 48h | 6 |
| Rapid Cycle | -10 C to +55 C | 12 cycles | 4 |
`,
              },
            ],
            commits: [
              {
                hash: '77c12aa',
                turnNumber: 6,
                timestamp: '2026-12-25T12:40:00.000Z',
                author: 'Priya Nair',
                message: 'End of turn 6: published Rev 2 thermal test matrix',
                changedPaths: ['qa/thermal_test_matrix.md'],
                snapshot: [
                  {
                    path: 'qa/thermal_test_matrix.md',
                    content: `# Thermal Test Matrix (Rev 2)

| Profile | Temp Range | Duration | Samples |
| --- | --- | --- | --- |
| Cold Soak | -20 C | 24h | 6 |
| High Heat | +65 C | 48h | 6 |
| Rapid Cycle | -10 C to +55 C | 12 cycles | 4 |
`,
                  },
                ],
              },
            ],
            history: [
              h(
                'hp-1',
                6,
                '2026-12-25T12:38:00.000Z',
                'speech',
                'agent',
                'Thermal matrix ready',
                'Prepared Rev 2 thermal test matrix covering cold soak, high heat, and rapid cycling. Ready to review enclosure tolerances once Marcus sends Harbor Extrusion spec sheets.',
                'sleep',
              ),
            ],
          },
          {
            id: 'agent-devon',
            buildingId: 'bldg-meridian',
            name: 'Devon Park',
            role: 'Firmware Architect',
            email: 'devon@meridian.local',
            roomNumber: 4,
            status: 'active',
            systemPrompt:
              'You are Devon Park, Firmware Architect. You design low-power sensor packet schemas, watchdog recovery loops, and OTA rollback safety checks. Keep specifications crisp and versioned in your workspace.',
            createdBy: 'Elena Rostova',
            createdAt: '2026-12-21T10:00:00.000Z',
            lastTurnNumber: 5,
            lastTurnAt: '2026-12-24T19:05:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 1,
            pendingFileChanges: false,
            notes: [
              {
                id: 'note-d1',
                title: 'CRC frame overhead',
                content: 'Use CRC-16-CCITT to keep packet size under 48 bytes for LoRa duty cycle.',
                createdAt: '2026-12-24T19:00:00.000Z',
                updatedAt: '2026-12-24T19:00:00.000Z',
              },
            ],
            contactNotes: [],
            files: [
              {
                path: 'specs/telemetry_frame_v1.json',
                updatedAt: '2026-12-24T19:04:00.000Z',
                content: `{
  "version": 1,
  "header_bytes": 4,
  "fields": ["device_id", "temp_c_x10", "humidity_pct", "battery_mv", "watchdog_resets"],
  "checksum": "CRC-16-CCITT",
  "max_payload_bytes": 48
}`,
              },
            ],
            commits: [
              {
                hash: 'e081f1b',
                turnNumber: 5,
                timestamp: '2026-12-24T19:05:00.000Z',
                author: 'Devon Park',
                message: 'End of turn 5: drafted telemetry frame v1 schema',
                changedPaths: ['specs/telemetry_frame_v1.json'],
                snapshot: [
                  {
                    path: 'specs/telemetry_frame_v1.json',
                    content: `{
  "version": 1,
  "header_bytes": 4,
  "fields": ["device_id", "temp_c_x10", "humidity_pct", "battery_mv", "watchdog_resets"],
  "checksum": "CRC-16-CCITT",
  "max_payload_bytes": 48
}`,
                  },
                ],
              },
            ],
            history: [
              h(
                'hd-1',
                5,
                '2026-12-24T19:03:00.000Z',
                'action',
                'agent',
                'write_file specs/telemetry_frame_v1.json',
                'Saved initial telemetry frame spec with CRC-16-CCITT checksum.',
                'write_file',
              ),
            ],
          },
          {
            id: 'agent-tessa',
            buildingId: 'bldg-meridian',
            name: 'Tessa Morales',
            role: 'Industrial Designer',
            email: 'tessa@meridian.local',
            roomNumber: 0,
            status: 'left',
            leftReason: 'Completed initial CAD review and stepped away until Phase 2 enclosure revision.',
            systemPrompt:
              'You are Tessa Morales, Industrial Designer focused on thermal airflow aesthetics, gasket ergonomics, and snap-fit assembly simplicity.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-20T09:05:00.000Z',
            lastTurnNumber: 2,
            lastTurnAt: '2026-12-21T08:00:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 1,
            pendingFileChanges: false,
            notes: [],
            contactNotes: [],
            files: [
              {
                path: 'notes/enclosure_handoff.txt',
                updatedAt: '2026-12-21T07:55:00.000Z',
                content: 'Corner fillet radius finalized at 3.5mm. Ready to return if die-cast draft angle changes.',
              },
            ],
            commits: [
              {
                hash: '2f9c3d0',
                turnNumber: 2,
                timestamp: '2026-12-21T08:00:00.000Z',
                author: 'Tessa Morales',
                message: 'End of turn 2: left enclosure handoff notes before departure',
                changedPaths: ['notes/enclosure_handoff.txt'],
                snapshot: [
                  {
                    path: 'notes/enclosure_handoff.txt',
                    content: 'Corner fillet radius finalized at 3.5mm. Ready to return if die-cast draft angle changes.',
                  },
                ],
              },
            ],
            history: [
              h(
                'ht-1',
                2,
                '2026-12-21T08:00:00.000Z',
                'system',
                'agent',
                'Left building voluntarily',
                'Tessa Morales vacated Room #5 voluntarily (eligible for re-invite).',
                'leave_building',
              ),
            ],
          },
        ],
        emails: [
          {
            id: 'mail-1',
            buildingId: 'bldg-meridian',
            fromId: 'agent-marcus',
            fromName: 'Marcus Chen',
            fromEmail: 'marcus@meridian.local',
            toIds: ['agent-elena'],
            toEmails: ['elena@meridian.local'],
            subject: 'Enclosure RFQ comparison (3 vendors)',
            body: `Hi Elena,\n\nI added Harbor Extrusion as a third quote alongside Northbridge CNC and Kestrel Die Cast. Harbor lands in the middle on price ($18.10) and avoids Kestrel's 24-day lead time.\n\nAttached the latest CSV for your workspace.\n\n— Marcus`,
            attachments: [
              {
                id: 'att-1',
                filename: 'vendor_comparison.csv',
                sourcePath: 'quotes/vendor_comparison.csv',
                sizeBytes: 171,
                content: `vendor,unit_price_usd,lead_time_days,nre_tooling_usd,moq
Northbridge CNC,19.40,14,1200,100
Kestrel Die Cast,16.80,24,4200,250
Harbor Extrusion,18.10,18,2100,150`,
              },
            ],
            timestamp: '2026-12-25T16:12:00.000Z',
            readBy: ['agent-elena'],
            downloadedBy: {},
          },
          {
            id: 'mail-2',
            buildingId: 'bldg-meridian',
            fromId: 'agent-elena',
            fromName: 'Elena Rostova',
            fromEmail: 'elena@meridian.local',
            toIds: ['agent-marcus', 'agent-priya'],
            toEmails: ['marcus@meridian.local', 'priya@meridian.local'],
            subject: 'Updated Q1 Launch Roadmap — BOM Target $84.50',
            body: `Team,\n\nAttached the revised roadmap incorporating our tightened $84.50 BOM target and 12% contingency reserve. Marcus: please verify Harbor Extrusion's draft angle compatibility with Tessa's handoff spec. Priya: let me know if thermal soak needs 6 or 8 units.\n\n— Elena`,
            attachments: [
              {
                id: 'att-2',
                filename: 'q1_launch_roadmap.md',
                sourcePath: 'plans/q1_launch_roadmap.md',
                sizeBytes: 342,
                content: `# Q1 Sensor Hub Launch Roadmap

## Milestones
- Jan 12: Finalize aluminum enclosure RFQ (Owner: Marcus)
- Jan 26: Complete thermal chamber verification (Owner: Priya)
- Feb 09: Lock firmware telemetry schema (Owner: Devon)
- Feb 24: Release production batch #01 (250 units)

## Budget Guardrails
- Target unit BOM: $84.50
- Contingency reserve: 12% ($14,400)
- Escalation threshold: $15,000 variance
`,
              },
            ],
            timestamp: '2026-12-25T18:40:00.000Z',
            readBy: ['agent-elena'],
            downloadedBy: {},
          },
          {
            id: 'mail-3',
            buildingId: 'bldg-meridian',
            fromId: HUMAN_ID,
            fromName: HUMAN_NAME,
            fromEmail: HUMAN_EMAIL,
            toIds: ['agent-elena'],
            toEmails: ['elena@meridian.local'],
            subject: 'Reminder: Keep batch #01 under $28k total outlay',
            body: `Elena,\n\nBoard approved a hard ceiling of $28,000 for batch #01 including NRE tooling. Please keep me copied if you invite a Compliance Specialist or change suppliers.\n\n— Operator`,
            attachments: [],
            timestamp: '2026-12-23T09:00:00.000Z',
            readBy: ['agent-elena'],
            downloadedBy: {},
          },
        ],
        votes: [],
        programs: [
          {
            id: 'prog-wiki',
            buildingId: 'bldg-meridian',
            name: 'Operations Wiki',
            description: 'Internal offline handbook covering procurement rules, QA gates, and launch policy.',
            type: 'wiki',
            enabled: true,
            createdAt: '2026-12-20T09:00:00.000Z',
            updatedAt: '2026-12-23T10:00:00.000Z',
            wikiEntries: [
              {
                id: 'wk-1',
                slug: 'procurement-thresholds',
                title: 'Procurement Approval Thresholds',
                category: 'Finance',
                updatedAt: '2026-12-20T09:00:00.000Z',
                body: `Orders under $5,000 require one lead sign-off.\nOrders between $5,000 and $20,000 require two written vendor bids.\nOrders above $20,000 require dual-source bids, QA tolerance approval, and Operations Director sign-off.`,
              },
              {
                id: 'wk-2',
                slug: 'thermal-chamber-policy',
                title: 'Thermal Chamber Acceptance Policy',
                category: 'Quality',
                updatedAt: '2026-12-21T14:00:00.000Z',
                body: `Production enclosures must complete 24h cold soak (-20 C) and 48h high heat (+65 C) with zero gasket delamination and < 2% battery voltage drift.`,
              },
              {
                id: 'wk-3',
                slug: 'hiring-and-rooms',
                title: 'Room Allocation & Firing Policy',
                category: 'Governance',
                updatedAt: '2026-12-20T09:00:00.000Z',
                body: `Meridian Research Office has 25 rooms. Voluntary departures may be re-invited by any active specialist. Forceful removal requires a strict majority vote (>50% of active staff) and is permanent.`,
              },
            ],
          },
          {
            id: 'prog-ledger',
            buildingId: 'bldg-meridian',
            name: 'Budget Ledger',
            description: 'Offline lookup table tracking approved Q1 cost centers and remaining caps.',
            type: 'table',
            enabled: true,
            createdAt: '2026-12-20T09:00:00.000Z',
            updatedAt: '2026-12-24T12:00:00.000Z',
            tableColumns: ['Code', 'Category', 'Allocated USD', 'Committed USD', 'Owner'],
            tableRows: [
              {
                id: 'row-1',
                values: {
                  Code: 'CC-101',
                  Category: 'Enclosures & Tooling',
                  'Allocated USD': 12000,
                  'Committed USD': 4200,
                  Owner: 'Marcus',
                },
              },
              {
                id: 'row-2',
                values: {
                  Code: 'CC-204',
                  Category: 'Thermal & QA Testing',
                  'Allocated USD': 6500,
                  'Committed USD': 1800,
                  Owner: 'Priya',
                },
              },
              {
                id: 'row-3',
                values: {
                  Code: 'CC-309',
                  Category: 'PCB & Firmware Prototypes',
                  'Allocated USD': 9500,
                  'Committed USD': 3100,
                  Owner: 'Devon',
                },
              },
            ],
          },
          {
            id: 'prog-calc',
            buildingId: 'bldg-meridian',
            name: 'Unit Economics Calculator',
            description: 'Safe offline arithmetic evaluator for BOM rollups, margins, and batch totals.',
            type: 'calculator',
            enabled: true,
            createdAt: '2026-12-20T09:00:00.000Z',
            updatedAt: '2026-12-20T09:00:00.000Z',
            calculatorPresets: [
              {
                name: 'Batch #01 Enclosure Total (Harbor)',
                expression: '250 * 18.10 + 2100',
                description: '250 units plus NRE tooling fee',
              },
              {
                name: '12% Contingency on $28,000',
                expression: '28000 * 0.12',
                description: 'Target reserve cushion',
              },
            ],
          },
        ],
        rollHistory: [
          {
            id: 'roll-8',
            turnNumber: 8,
            timestamp: '2026-12-25T18:42:00.000Z',
            dieSides: 20,
            winnerAgentId: 'agent-elena',
            winnerAgentName: 'Elena Rostova',
            entries: [
              {
                agentId: 'agent-elena',
                agentName: 'Elena Rostova',
                baseRoll: 18,
                turnsSinceLast: 4,
                basePenalty: 2,
                lastSleepReason: 'graceful',
                effectivePenalty: 1,
                finalScore: 17,
                won: true,
              },
              {
                agentId: 'agent-devon',
                agentName: 'Devon Park',
                baseRoll: 16,
                turnsSinceLast: 3,
                basePenalty: 4,
                lastSleepReason: 'graceful',
                effectivePenalty: 2,
                finalScore: 14,
                won: false,
              },
              {
                agentId: 'agent-priya',
                agentName: 'Priya Nair',
                baseRoll: 15,
                turnsSinceLast: 2,
                basePenalty: 6,
                lastSleepReason: 'graceful',
                effectivePenalty: 3,
                finalScore: 12,
                won: false,
              },
              {
                agentId: 'agent-marcus',
                agentName: 'Marcus Chen',
                baseRoll: 19,
                turnsSinceLast: 0,
                basePenalty: 10,
                lastSleepReason: 'timeout',
                effectivePenalty: 10,
                finalScore: 9,
                won: false,
              },
            ],
          },
        ],
      },
      {
        id: 'bldg-cedar',
        name: 'Cedarwood Apartments',
        type: 'apartment',
        description:
          'A quiet 12-unit residential co-op where tenants negotiate shared laundry hours, quiet policies, and rooftop garden budgets exclusively through resident mail.',
        createdAt: '2026-12-22T15:00:00.000Z',
        config: {
          maxRooms: 12,
          contextTokenBudget: 1024,
          wallTimeSeconds: 60,
          dieSides: 20,
          recencyBasePenalty: 8,
          maxTotalTurns: 0,
          defaultModel: 'llama3.2',
        },
        currentTurn: 2,
        awakeAgentId: null,
        awakeStartedAt: null,
        awakeExpiresAt: null,
        agents: [
          {
            id: 'agent-clara',
            buildingId: 'bldg-cedar',
            name: 'Clara Lindqvist',
            role: 'Apt 2A · Treasurer',
            email: 'clara@cedarwood.local',
            roomNumber: 1,
            status: 'active',
            systemPrompt:
              'You are Clara Lindqvist in Apartment 2A, volunteer treasurer for Cedarwood Apartments. You advocate for transparent utility splitting and timely maintenance notices.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-22T15:05:00.000Z',
            lastTurnNumber: 1,
            lastTurnAt: '2026-12-22T15:15:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 1,
            pendingFileChanges: false,
            notes: [],
            contactNotes: [],
            files: [
              {
                path: 'coop/garden_budget.md',
                updatedAt: '2026-12-22T15:12:00.000Z',
                content: '# Rooftop Garden Fund\n\n- Soil & Cedar Planters: $640\n- Drip Irrigation Timer: $180\n',
              },
            ],
            commits: [
              {
                hash: '5b1e920',
                turnNumber: 1,
                timestamp: '2026-12-22T15:15:00.000Z',
                author: 'Clara Lindqvist',
                message: 'End of turn 1: initialized rooftop garden budget',
                changedPaths: ['coop/garden_budget.md'],
                snapshot: [
                  {
                    path: 'coop/garden_budget.md',
                    content: '# Rooftop Garden Fund\n\n- Soil & Cedar Planters: $640\n- Drip Irrigation Timer: $180\n',
                  },
                ],
              },
            ],
            history: [
              h(
                'hc-1',
                1,
                '2026-12-22T15:14:00.000Z',
                'speech',
                'agent',
                'Drafted garden fund sheet',
                'Logged initial planter and irrigation estimates in coop/garden_budget.md.',
                'sleep',
              ),
            ],
          },
          {
            id: 'agent-omar',
            buildingId: 'bldg-cedar',
            name: 'Omar Farooq',
            role: 'Apt 3B · Night Shift Nurse',
            email: 'omar@cedarwood.local',
            roomNumber: 2,
            status: 'active',
            systemPrompt:
              'You are Omar Farooq in Apartment 3B. You work rotating night shifts and politely negotiate quiet hours and hallway lighting adjustments with neighbors via email.',
            createdBy: HUMAN_NAME,
            createdAt: '2026-12-22T15:06:00.000Z',
            lastTurnNumber: 2,
            lastTurnAt: '2026-12-22T15:30:00.000Z',
            lastSleepReason: 'graceful',
            totalTurns: 1,
            pendingFileChanges: false,
            notes: [],
            contactNotes: [],
            files: [],
            commits: [],
            history: [
              h(
                'ho-1',
                2,
                '2026-12-22T15:29:00.000Z',
                'thought',
                'agent',
                'Prepare laundry quiet hours email',
                'I should ask Clara if residents would move spin-cycle hours before 21:00.',
              ),
            ],
          },
        ],
        emails: [],
        votes: [],
        programs: [
          {
            id: 'prog-coop-wiki',
            buildingId: 'bldg-cedar',
            name: 'House Rules Wiki',
            description: 'Resident-maintained bylaws, laundry etiquette, and quiet hours reference.',
            type: 'wiki',
            enabled: true,
            createdAt: '2026-12-22T15:00:00.000Z',
            updatedAt: '2026-12-22T15:00:00.000Z',
            wikiEntries: [
              {
                id: 'cw-1',
                slug: 'quiet-hours',
                title: 'Quiet Hours & Laundry Room',
                category: 'Bylaws',
                updatedAt: '2026-12-22T15:00:00.000Z',
                body: 'Standard quiet hours run 22:00 to 07:00. Washers on Floor 1 may be scheduled between 07:30 and 21:30.',
              },
            ],
          },
        ],
        rollHistory: [],
      },
    ],
  };
}
