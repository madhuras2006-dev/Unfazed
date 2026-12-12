import { useEffect, useRef, useState } from 'react';
import useChat from '../../hooks/useChat.js';
import MessageBubble from './MessageBubble.jsx';
import Button from '../common/Button.jsx';
import Alert from '../common/Alert.jsx';
import { browserTz } from '../../utils/time.js';

/**
 * Chat panel. role: 'therapist' | 'client'. Typing indicators and read receipts included.
 */
export default function ChatWindow({ role, token, clientId, fetchHistory, title, onActivity }) {
  const { messages, connected, otherTyping, error, send, typing } = useChat({ role, token, clientId, fetchHistory, onActivity });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const tz = browserTz();
  const lastMine = [...messages].reverse().find((m) => m.sender === role);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, otherTyping]);

  const submit = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const res = await send(body);
    if (res.ok) setText('');
    setSending(false);
  };

  return (
    <section aria-label={title || 'Chat'} className="flex h-[70vh] min-h-[420px] flex-col rounded-2xl border border-mist-200 bg-white">
      <header className="flex items-center justify-between border-b border-mist-200 px-4 py-3">
        <h2 className="font-display text-lg font-bold text-pine-900">{title || 'Messages'}</h2>
        <span className={`flex items-center gap-1.5 text-xs ${connected ? 'text-moss-500' : 'text-slate-soft'}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${connected ? 'bg-moss-500' : 'bg-mist-400'}`} />{connected ? 'Live' : 'Connecting...'}</span>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 && connected && <p className="py-10 text-center text-sm text-slate-soft">No messages yet. Say hello.</p>}
        <ul className="space-y-3">
          {messages.map((m) => <MessageBubble key={m.id} message={m} mine={m.sender === role} tz={tz} showSeen={lastMine?.id === m.id} />)}
        </ul>
        {otherTyping && <p className="mt-3 text-xs italic text-slate-soft" role="status">{role === 'client' ? 'Your therapist is' : 'They are'} typing...</p>}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} className="border-t border-mist-200 p-3">
        {error && <div className="mb-2"><Alert type="error">{error}</Alert></div>}
        <div className="flex gap-2">
          <label htmlFor={`chat-input-${role}`} className="sr-only">Write a message</label>
          <input id={`chat-input-${role}`} value={text} maxLength={2000} autoComplete="off" placeholder="Write a message" disabled={!connected}
            onChange={(e) => { setText(e.target.value); typing(); }}
            className="min-w-0 flex-1 rounded-lg border border-mist-200 px-3 py-2.5 text-sm focus:border-moss-500 focus:outline-none disabled:bg-mist-50" />
          <Button type="submit" loading={sending} disabled={!connected || !text.trim()}>Send</Button>
        </div>
        <p className="mt-2 text-xs text-slate-soft">Please do not use chat for emergencies. If you are in crisis, call your local emergency number.</p>
      </form>
    </section>
  );
}
