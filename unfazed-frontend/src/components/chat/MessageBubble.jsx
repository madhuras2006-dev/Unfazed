import { fmtTime } from '../../utils/time.js';

/** One message. The text is rendered as plain text (React escapes it), never as HTML. */
export default function MessageBubble({ message, mine, tz, showSeen }) {
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${mine ? 'rounded-br-md bg-pine-900 text-white' : 'rounded-bl-md bg-mist-100 text-ink'}`}>
        <p className="whitespace-pre-wrap break-words">{message.body}</p>
        <p className={`mt-1 text-[11px] ${mine ? 'text-moss-300' : 'text-slate-soft'}`}>
          {fmtTime(message.createdAt, tz)}{mine && showSeen && message.readAt ? ' - Seen' : ''}
        </p>
      </div>
    </li>
  );
}
