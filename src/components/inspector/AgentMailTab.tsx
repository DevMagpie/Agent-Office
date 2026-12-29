import { Download, Paperclip, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { HUMAN_EMAIL, HUMAN_ID, HUMAN_NAME } from '../../simulation/engine';
import type { Agent, Building } from '../../simulation/types';

interface AgentMailTabProps {
  building: Building;
  agent: Agent;
  masquerade: boolean;
  onRunAction: (tool: string, args: Record<string, unknown>) => Promise<void>;
}

export function AgentMailTab({
  building,
  agent,
  masquerade,
  onRunAction,
}: AgentMailTabProps) {
  const [mailbox, setMailbox] = useState<'inbox' | 'sent' | 'compose'>('inbox');
  const [toIds, setToIds] = useState<string[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const inbox = building.emails
    .filter((e) => e.toIds.includes(agent.id))
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const sent = building.emails
    .filter((e) => e.fromId === agent.id)
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const recipients = [
    { id: HUMAN_ID, name: HUMAN_NAME, email: HUMAN_EMAIL },
    ...building.agents
      .filter((a) => a.id !== agent.id)
      .map((a) => ({ id: a.id, name: a.name, email: a.email })),
  ];

  const toggleRecipient = (id: string) => {
    setToIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAttachment = (path: string) => {
    setAttachments((prev) =>
      prev.includes(path) ? prev.filter((x) => x !== path) : [...prev, path],
    );
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!toIds.length || !subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      await onRunAction('send_email', {
        to: toIds,
        subject: subject.trim(),
        body: body.trim(),
        attachments,
      });
      setSubject('');
      setBody('');
      setAttachments([]);
      setToIds([]);
      setMailbox('sent');
    } finally {
      setSending(false);
    }
  };

  const handleDownload = async (emailId: string, attId: string, filename: string) => {
    await onRunAction('download_attachment', {
      emailId,
      attachmentId: attId,
      destPath: `downloads/${filename}`,
    });
  };

  const list = mailbox === 'inbox' ? inbox : sent;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-3">
        <div className="inline-flex items-center rounded-md border border-[#E2E6EC] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setMailbox('inbox')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              mailbox === 'inbox'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Inbox ({inbox.length})
          </button>
          <button
            type="button"
            onClick={() => setMailbox('sent')}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              mailbox === 'sent'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Sent ({sent.length})
          </button>
          {masquerade && (
            <button
              type="button"
              onClick={() => setMailbox('compose')}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                mailbox === 'compose'
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Compose as {agent.name.split(' ')[0]}
            </button>
          )}
        </div>
        <span className="text-xs font-mono text-[#64748B]">{agent.email}</span>
      </div>

      {mailbox === 'compose' && masquerade ? (
        <form onSubmit={handleSend} className="space-y-4 max-w-2xl">
          <div>
            <span className="block text-xs font-medium text-[#475569] mb-1.5">Recipients</span>
            <div className="flex flex-wrap gap-2">
              {recipients.map((r) => (
                <label
                  key={r.id}
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs cursor-pointer ${
                    toIds.includes(r.id)
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E2E6EC] bg-white text-[#475569]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={toIds.includes(r.id)}
                    onChange={() => toggleRecipient(r.id)}
                    className="sr-only"
                  />
                  <span>{r.name}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="masq-subject" className="block text-xs font-medium text-[#475569] mb-1">
              Subject
            </label>
            <input
              id="masq-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Updated enclosure lead-time numbers"
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="masq-body" className="block text-xs font-medium text-[#475569] mb-1">
              Message Body
            </label>
            <textarea
              id="masq-body"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write message as this agent..."
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              required
            />
          </div>

          {agent.files.length > 0 && (
            <div>
              <span className="block text-xs font-medium text-[#475569] mb-1.5">
                Attach Workspace Files
              </span>
              <div className="flex flex-wrap gap-2">
                {agent.files.map((f) => (
                  <label
                    key={f.path}
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-mono cursor-pointer ${
                      attachments.includes(f.path)
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E2E6EC] bg-white text-[#475569]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={attachments.includes(f.path)}
                      onChange={() => toggleAttachment(f.path)}
                      className="sr-only"
                    />
                    <Paperclip className="h-3 w-3" aria-hidden="true" />
                    <span>{f.path}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={sending || toIds.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {sending ? 'Sending...' : 'Send Email'}
          </button>
        </form>
      ) : list.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#64748B]">
          No messages in {mailbox}.
        </div>
      ) : (
        <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-md bg-white">
          {list.map((msg) => (
            <div key={msg.id} className="p-4 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="text-sm font-semibold text-[#0F172A]">{msg.subject}</div>
                <div className="text-xs text-[#64748B] tabular-nums">
                  {new Date(msg.timestamp).toLocaleString()}
                </div>
              </div>
              <div className="text-xs text-[#64748B]">
                From <span className="text-[#0F172A] font-medium">{msg.fromName}</span> ({msg.fromEmail}) · To{' '}
                <span className="font-mono">{msg.toEmails.join(', ')}</span>
              </div>
              <p className="text-sm text-[#334155] whitespace-pre-wrap leading-relaxed pt-1">
                {msg.body}
              </p>

              {msg.attachments.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-2">
                  {msg.attachments.map((att) => {
                    const alreadyDownloaded = (msg.downloadedBy[agent.id] ?? []).includes(att.id);
                    return (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-2 rounded border border-[#E2E6EC] bg-[#FAFBFC] px-2.5 py-1.5 text-xs"
                      >
                        <Paperclip className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                        <span className="font-mono text-[#0F172A]">{att.filename}</span>
                        <span className="text-[#64748B] tabular-nums">{att.sizeBytes}B</span>
                        {mailbox === 'inbox' && masquerade && (
                          <button
                            type="button"
                            onClick={() => handleDownload(msg.id, att.id, att.filename)}
                            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:text-[#1E40AF] ml-1"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            {alreadyDownloaded ? 'Re-copy' : 'Download'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
