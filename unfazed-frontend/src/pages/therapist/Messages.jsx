import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import ChatWindow from '../../components/chat/ChatWindow.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Alert from '../../components/common/Alert.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { TOKEN_KEY } from '../../api/axiosInstance.js';
import { fmtDate } from '../../utils/time.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Messages() {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const active = params.get('client');

  const load = useCallback(() => api.get('/chat/conversations').then((r) => setList(r.data.conversations)).catch((e) => setError(e.userMessage)), []);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const current = list?.find((c) => c.clientId === active);
  const fetchHistory = useCallback(() => api.get(`/chat/${active}/messages`).then((r) => r.data.messages), [active]);

  if (!list) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Messages</h1>
      <p className="mt-1 text-slate-soft">Chat with your clients in real time. Messages are stored securely and only you and that client can read them.</p>
      {list.length === 0 ? <div className="mt-6"><EmptyState title="No clients to message yet">Once you have clients, you can chat with them here.</EmptyState></div> : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[300px_1fr]">
          <ul className={`space-y-2 ${active ? 'hidden lg:block' : ''}`} aria-label="Conversations">
            {list.map((c) => (
              <li key={c.clientId}>
                <button onClick={() => { setParams({ client: c.clientId }); load(); }} aria-current={c.clientId === active}
                  className={`w-full rounded-xl border p-4 text-left hover:border-moss-500 ${c.clientId === active ? 'border-pine-900 bg-mist-100' : 'border-mist-200 bg-white'}`}>
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-pine-900">{c.name}</span>{c.unread > 0 && <span className="rounded-full bg-marigold-400 px-2 py-0.5 text-xs font-bold text-pine-950" aria-label={`${c.unread} unread`}>{c.unread}</span>}</div>
                  <p className="mt-1 truncate text-xs text-slate-soft">{c.lastMessage ? `${c.lastMessage.sender === 'therapist' ? 'You: ' : ''}${c.lastMessage.body}` : 'No messages yet'}</p>
                  {c.lastMessage && <p className="text-[11px] text-slate-soft">{fmtDate(c.lastMessage.createdAt, tz)}</p>}
                </button>
              </li>
            ))}
          </ul>
          <div className={active ? '' : 'hidden lg:block'}>
            {active && current ? (
              <>
                <button onClick={() => setParams({})} className="mb-3 text-sm font-medium text-pine-900 underline lg:hidden">‹ All conversations</button>
                <ChatWindow key={active} role="therapist" token={localStorage.getItem(TOKEN_KEY)} clientId={active} fetchHistory={fetchHistory} title={current.name} onActivity={load} />
              </>
            ) : <div className="rounded-2xl border border-dashed border-mist-400 bg-white p-10 text-center text-sm text-slate-soft">Choose a conversation.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
