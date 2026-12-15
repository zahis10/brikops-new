import React from 'react';
import { Mic, Square } from 'lucide-react';
import { VOICE } from '../../utils/assistantVoice';

// #659: Viola's field with its microphone. `children` is the field itself — the window keeps it, with everything it does. `voice` is useDictation's.
// Where she cannot listen (voice.engine is null) nothing is added to the field, and the line under it is the line of today.
// The button is round, 44 px, at the end of the field (its left side: the text is written from the right). While she listens it is red, with a square —
// the same press stops her — and the line under the field says that she listens. While she answers (`busy`) the button rests.
// The window's one main button stays "המשך"; this one is never orange. Only classes that the app's CSS already has: the room the button needs inside
// the field is the field's own style (FIELD_ROOM).
export const FIELD_ROOM = { paddingLeft: 56 };

const AssistantVoiceField = ({ voice, busy, children }) => (
  <>
    <div className="relative">
      {children}
      {voice.engine && (
        <button
          type="button"
          onClick={voice.listening ? voice.stop : voice.start}
          aria-label={voice.listening ? VOICE.stop : VOICE.start}
          aria-pressed={voice.listening}
          disabled={busy && !voice.listening}
          className={`absolute bottom-2 left-2 flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${voice.listening ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          {voice.listening ? <Square className="h-4 w-4 fill-current" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
        </button>
      )}
    </div>
    {voice.engine ? (
      <p aria-live="polite" className={`mt-1.5 flex items-center gap-1.5 text-xs ${voice.listening ? 'text-red-600' : 'text-slate-500'}`}>
        {voice.listening ? <span className="h-2 w-2 shrink-0 rounded-full bg-red-500 animate-pulse" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        {voice.listening ? VOICE.listening : (voice.problem || VOICE.idle)}
      </p>
    ) : (
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
        <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        אפשר גם להכתיב, עם המיקרופון של המקלדת.
      </p>
    )}
  </>
);

export default AssistantVoiceField;
