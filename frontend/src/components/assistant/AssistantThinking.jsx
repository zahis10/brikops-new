import React, { useEffect, useRef } from 'react';
import { THINKING } from '../../utils/assistantModel';
import VIOLA from './violaPicture';

// While the AI model is asked, Viola shows that she is thinking: in the box where her answer will come, with her face — the word "חושבת" and three dots
// that light up one after the other. So a second or two of waiting does not look like a window that is stuck.
// The dots move with the app's own loading-dots animation (@keyframes dotFade, components/splash/splash.css — it is in the one CSS file of the app), set here
// as an inline style: no CSS is added. Each dot is 0.2 seconds behind the one before it; the delays are negative, so that the dots are in the middle of their
// round from the first moment (with a positive delay a dot would wait fully lit). For a person who asked the device for less motion the dots stand still.
const lessMotion = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const AssistantThinking = () => {
  const box = useRef(null);
  const still = lessMotion();
  // it must be seen, also when the keyboard is open
  useEffect(() => { if (box.current && box.current.scrollIntoView) box.current.scrollIntoView({ block: 'nearest' }); }, []);
  return (
    <div ref={box} role="status" aria-live="polite" aria-label={THINKING} data-assistant-thinking="" className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-3">
      <div className="flex items-center gap-3" aria-hidden="true">
        <img src={VIOLA} alt="" draggable={false} className="h-10 w-10 shrink-0 rounded-full border border-amber-300 bg-white object-cover object-top" />
        <p className="flex items-center gap-2 text-sm font-semibold leading-snug text-slate-900">
          חושבת
          <span className="flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <span key={i} data-dot="" className="h-2.5 w-2.5 rounded-full bg-amber-600" style={still ? undefined : { animation: 'dotFade 1.2s ease-in-out infinite', animationDelay: `${(i * 0.2 - 1.2).toFixed(1)}s` }} />
            ))}
          </span>
        </p>
      </div>
    </div>
  );
};

export default AssistantThinking;
