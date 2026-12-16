import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { engineOf, listenApp, listenWeb, problemOf } from '../../utils/assistantVoice';

// #659: the microphone of Viola's window. Where she can listen (assistantVoice.engineOf) is read once, when her window opens; where she cannot, there is
// no button. #660: in the store app she listens through the phone's own speech recognition — only in a version of the app that has it (an older
// version: no button, and nothing here touches it).
const recognitionOf = () => (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
const PhoneSpeech = registerPlugin('SpeechRecognition');
export const voiceEngine = () => {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const native = Capacitor.isNativePlatform();
  return engineOf({ native, plugin: native && Capacitor.isPluginAvailable('SpeechRecognition'), recognition: !!recognitionOf(), ua: nav.userAgent, touchPoints: nav.maxTouchPoints });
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
    const one = {
      max,
      onWords: (words) => { if (live.current === me) told.current.onWords(words); },
      end: (words, code) => {
        if (live.current !== me) return;
        live.current = null;
        setListening(false);
        if (words) told.current.onDone(words); else setProblem(problemOf(code));
      },
    };
    me.handle = engine === 'app' ? listenApp(PhoneSpeech, one) : listenWeb(recognitionOf(), one);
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
