import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { engineOf, listenWeb, problemOf } from '../../utils/assistantVoice';

// #659: the microphone of Viola's window. Where she can listen (assistantVoice.engineOf) is read once, when her window opens; where she cannot, there is
// no button. In the store app she cannot, in this batch: nothing here touches a microphone there.
const recognitionOf = () => (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
export const voiceEngine = () => {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return engineOf({ native: Capacitor.isNativePlatform(), recognition: !!recognitionOf(), ua: nav.userAgent, touchPoints: nav.maxTouchPoints });
};

// onWords(words) — what was heard so far (it goes into her field as it is heard); onDone(words) — listening ended with words: she answers them.
// `problem` is what she says when it ended with nothing; it is cleared when listening starts again.
export function useDictation({ max, onWords, onDone }) {
  const [engine] = useState(voiceEngine);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState(null);
  const live = useRef(null);     // the listening that runs now
  const told = useRef({ onWords, onDone });
  told.current = { onWords, onDone };

  const start = useCallback(() => {
    if (!engine || live.current) return;
    const me = {};
    live.current = me;
    setProblem(null);
    setListening(true);
    me.handle = listenWeb(recognitionOf(), {
      max,
      onWords: (words) => { if (live.current === me) told.current.onWords(words); },
      end: (words, code) => {
        if (live.current !== me) return;
        live.current = null;
        setListening(false);
        if (words) told.current.onDone(words); else setProblem(problemOf(code));
      },
    });
  }, [engine, max]);

  const stop = useCallback(() => { const me = live.current; if (me && me.handle) me.handle.stop(); }, []);

  // her window closed while she listens: listening stops, and nothing that was heard is answered
  useEffect(() => () => {
    const me = live.current;
    live.current = null;
    if (me && me.handle) me.handle.abort();
  }, []);

  return { engine, listening, problem, start, stop };
}
