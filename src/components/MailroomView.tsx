import { Paperclip, Plus, Send, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { HUMAN_EMAIL, HUMAN_ID } from '../simulation/engine';
import type { Building } from '../simulation/types';

interface MailroomViewProps {
  building: Building;
  onSendEmail: (payload: {
    toIds: string[];
    subject: string;
    body: string;
    attachments: Array<{ filename: string; content: string }>;
  }) => Promise<void>;
}

export function MailroomView({ building, onSendEmail }: MailroomViewProps) {
  const [filter, setFilter] = useState<'all' | 'human'>('all');
  const [toIds, setToIds] = useState<string[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attFilename, setAttFilename] = useState('');
  const [attContent, setAttContent] = useState('');
  const [attachments, setAttachments] = useState<Array<{ filename: string; content: string }>>([]);
  const [sending, setSending] = useState(false);

  const visibleEmails = building.emails
    .filter((m) =>
      filter === 'all' ? true : m.fromId === HUMAN_ID || m.toIds.includes(HUMAN_ID),
    )
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const toggleRecipient = (id: string) => {
    setToIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAddAttachment = () => {
    if (!attFilename.trim()) return;
    setAttachments((prev) => [
      ...prev,
      { filename: attFilename.trim(), content: attContent },
    ]);
    setAttFilename('');
    setAttContent('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!toIds.length || !subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      await onSendEmail({
        toIds,
        subject: subject.trim(),
        body: body.trim(),
        attachments,
      });
      setToIds([]);
      setSubject('');
      setBody('');
      setAttachments([]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E6EC] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Mailroom
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            The only communication channel inside {building.name}. Email agents directly as{' '}
            <span className="font-mono text-[#0F172A]">{HUMAN_EMAIL}</span> or review building-wide traffic.
          </p>
        </div>

        <div className="inline-flex items-center rounded-md border border-[#E2E6EC] bg-white p-0.5 self-start">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              filter === 'all'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            All Traffic ({building.emails.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('human')}
            className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              filter === 'human'
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Operator Mail
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        {/* Compose as Human Operator */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-2 rounded-lg border border-[#E2E6EC] bg-white p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Send as Human Operator
          </h2>

          <div>
            <span className="block text-xs font-medium text-[#475569] mb-1.5">To</span>
            {building.agents.length === 0 ? (
              <p className="text-xs text-[#64748B]">Add agents first to send messages.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {building.agents.map((a) => (
                  <label
                    key={a.id}
                    className={`inline-flex items-center rounded border px-2.5 py-1 text-xs cursor-pointer ${
                      toIds.includes(a.id)
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E2E6EC] bg-white text-[#475569]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={toIds.includes(a.id)}
                      onChange={() => toggleRecipient(a.id)}
                      className="sr-only"
                    />
                    {a.name}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="op-subject" className="block text-xs font-medium text-[#475569] mb-1">
              Subject
            </label>
            <input
              id="op-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Updated project constraint"
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="op-body" className="block text-xs font-medium text-[#475569] mb-1">
              Body
            </label>
            <textarea
              id="op-body"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write instructions or feedback..."
              className="w-full rounded-md border border-[#E2E6EC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              required
            />
          </div>

          {/* Optional File Attachment */}
          <div className="pt-2 border-t border-[#F0F2F5] space-y-2">
            <span className="block text-xs font-medium text-[#475569]">
              Attach File (optional)
            </span>
            <input
              type="text"
              value={attFilename}
              onChange={(e) => setAttFilename(e.target.value)}
              placeholder="brief.md"
              aria-label="Attachment filename"
              className="w-full rounded border border-[#E2E6EC] px-2.5 py-1.5 text-xs font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
            <textarea
              rows={2}
              value={attContent}
              onChange={(e) => setAttContent(e.target.value)}
              placeholder="Attachment contents..."
              aria-label="Attachment contents"
              className="w-full rounded border border-[#E2E6EC] px-2.5 py-1.5 text-xs font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="button"
              disabled={!attFilename.trim()}
              onClick={handleAddAttachment}
              className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F0F2F5] disabled:opacity-50"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add Attachment
            </button>

            {attachments.length > 0 && (
              <ul className="space-y-1 pt-1">
                {attachments.map((att, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between text-xs font-mono text-[#0F172A] bg-[#FAFBFC] border border-[#E2E6EC] rounded px-2.5 py-1"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Paperclip className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                      {att.filename}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-[#94A3B8] hover:text-[#B91C1C]"
                      aria-label={`Remove attachment ${att.filename}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="submit"
            disabled={sending || toIds.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:bg-[#E2E6EC] disabled:text-[#64748B]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>

        {/* Email Traffic Feed */}
        <section className="xl:col-span-3 rounded-lg border border-[#E2E6EC] bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E6EC] bg-[#FAFBFC] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">
              Message Archive
            </h2>
            <span className="text-xs text-[#64748B] tabular-nums">
              {visibleEmails.length} messages
            </span>
          </div>

          {visibleEmails.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B]">
              No messages recorded in this view yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E6EC]">
              {visibleEmails.map((msg) => (
                <article key={msg.id} className="p-5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{msg.subject}</h3>
                    <span className="text-xs text-[#64748B] tabular-nums shrink-0">
                      {new Date(msg.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B]">
                    From <span className="font-medium text-[#0F172A]">{msg.fromName}</span>{' '}
                    <span className="font-mono">({msg.fromEmail})</span> →{' '}
                    <span className="font-mono">{msg.toEmails.join(', ')}</span>
                  </div>
                  <p className="text-sm text-[#334155] whitespace-pre-wrap leading-relaxed pt-1">
                    {msg.body}
                  </p>
                  {msg.attachments.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-2">
                      {msg.attachments.map((att) => (
                        <span
                          key={att.id}
                          className="inline-flex items-center gap-1.5 rounded border border-[#E2E6EC] bg-[#FAFBFC] px-2.5 py-1 text-xs font-mono text-[#0F172A]"
                        >
                          <Paperclip className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                          {att.filename} ({att.sizeBytes}B)
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
