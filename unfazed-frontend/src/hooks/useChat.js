import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { socketUrl } from '../utils/format.js';

/**
 * Real-time chat for ONE conversation.
 *  role "therapist": token = login JWT, clientId = whose conversation
 *  role "client"   : token = private link token
 * fetchHistory() loads saved messages; live ones arrive over the socket.
 */
export default function useChat({ role, token, clientId, fetchHistory, onActivity }) {
  const [messages, setMessages] = useState([]);
  const [connected, setConnected] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [error, setError] = useState('');
  const socketRef = useRef(null);
  const typingTimer = useRef(null);
  const typingSent = useRef(false);
  const activity = useRef(onActivity);
  activity.current = onActivity;

  const addMessages = useCallback((incoming) => {
    setMessages((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...cur, ...fresh] : cur;
    });
  }, []);

  useEffect(() => {
    if (!token || (role === 'therapist' && !clientId)) return undefined;
    let cancelled = false;
    setMessages([]); setError('');
    const socket = io(socketUrl(), { auth: { role, token }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    const markRead = () => socket.emit('messages:read', { clientId });

    const open = async () => {
      if (role === 'therapist') {
        const joined = await new Promise((resolve) => socket.emit('conversation:join', { clientId }, resolve));
        if (!joined?.ok) { setError(joined?.error || 'Could not open this conversation'); return; }
      }
      try { const history = await fetchHistory(); if (!cancelled) { setMessages(history); markRead(); } } catch { setError('Could not load earlier messages'); }
      setConnected(true);
    };
    socket.on('connect', open);
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => { setConnected(false); setError('Chat could not connect. Retrying...'); });

    socket.on('message:new', ({ message, clientId: cid }) => {
      if (role === 'therapist' && cid !== clientId) return;
      addMessages([message]);
      if (message.sender !== role && document.visibilityState === 'visible') markRead();
      activity.current?.();
    });
    socket.on('typing', ({ from, typing }) => {
      if (from === role) return;
      setOtherTyping(typing);
      clearTimeout(typingTimer.current);
      if (typing) typingTimer.current = setTimeout(() => setOtherTyping(false), 3500);
    });
    socket.on('messages:read', ({ by, at }) => {
      if (by === role) return;
      setMessages((cur) => cur.map((m) => (m.sender === role && !m.readAt ? { ...m, readAt: at } : m)));
    });

    return () => { cancelled = true; clearTimeout(typingTimer.current); socket.close(); socketRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, token, clientId]);

  const send = useCallback((body) => new Promise((resolve) => {
    const socket = socketRef.current;
    if (!socket) return resolve({ ok: false, error: 'Not connected' });
    socket.emit('message:send', { clientId, body }, (res) => {
      if (res?.ok) { addMessages([res.message]); setError(''); } else setError(res?.error || 'Message not sent');
      resolve(res || { ok: false });
    });
    return undefined;
  }), [clientId, addMessages]);

  const typing = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    if (!typingSent.current) { socket.emit('typing', { clientId, typing: true }); typingSent.current = true; }
    clearTimeout(typing.timer);
    typing.timer = setTimeout(() => { socket.emit('typing', { clientId, typing: false }); typingSent.current = false; }, 1800);
  }, [clientId]);

  return { messages, connected, otherTyping, error, send, typing };
}
