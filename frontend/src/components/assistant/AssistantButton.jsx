import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AssistantSheet from './AssistantSheet';
import useArrival from './useArrival';
import useBrief from './useBrief';
import VIOLA from './violaPicture';
import { greeting } from '../../utils/assistantSwitch';
import { helloOf } from '../../utils/assistantBrief';

// Viola's button: a round floating button with her face, in the same place on every screen of a project — the bottom-left corner.
// It is meant to be seen and never to be in the way:
//   - nothing blinks and nothing pops up; a short greeting stands next to it for a few seconds on every entry into a project —
//     and when something that is relevant to the user waits there, its last line says how many things (#679: useBrief.js);
//   - where the page has its own bar or floating button in that corner, it sits right above it;
//   - while a window covers the screen, or while the user is typing, it is not there;
//   - at the very end of a long page it steps aside if it would hide the last line (there is nowhere further to scroll).
const SIZE = 56;
const EDGE = 20;          // from the left edge
const BASE = 24;          // from the bottom
const GAP = 12;           // above whatever already sits there
const HELLO_AFTER_MS = 900;
const HELLO_FOR_MS = 6000;

// Is the user typing? (read from the page itself every time, so it can never get stuck)
const isField = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

// What is under the place where the button wants to sit? A bar or a floating button of the page -> sit above it.
// Something that covers the whole screen (a window, a dimmed layer, a viewer) -> hide.
function lookUnder(own) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const mine = (el) => !!own && (el === own || own.contains(el));
  let bottom = BASE;
  for (let pass = 0; pass < 3; pass++) {
    const fixed = document.elementsFromPoint(EDGE + SIZE / 2, vh - bottom - SIZE / 2).find((el) => !mine(el) && window.getComputedStyle(el).position === 'fixed');
    if (!fixed) break;
    const r = fixed.getBoundingClientRect();
    if (r.width >= vw * 0.9 && r.height >= vh * 0.9) return { hidden: true, bottom: BASE };
    bottom = Math.max(bottom + 1, Math.round(vh - r.top) + GAP);
  }
  // the end of a long page: is the last line under the button? (the page itself, or a tall card, is only a background)
  const doc = document.documentElement;
  if (doc.scrollHeight > vh + 4 && doc.scrollHeight - (window.scrollY + vh) <= 4) {
    const top = document.elementsFromPoint(EDGE + SIZE / 2, vh - bottom - SIZE / 2).find((el) => !mine(el));
    if (top && top.getBoundingClientRect().height < vh * 0.6) return { hidden: true, bottom };
  }
  return { hidden: false, bottom };
}

const AssistantButton = ({ projectId }) => {
  const { pathname } = useLocation();
  const ref = useRef(null);
  const [place, setPlace] = useState({ hidden: false, bottom: BASE });
  const [typing, setTyping] = useState(false);
  const [hello, setHello] = useState(false);
  const [open, setOpen] = useState(false);
  const [again, setAgain] = useState(null);   // the sentence of a page the AI model named, when the person said "לא נכון": her window opens on it again
  const go = useArrival();   // she goes to a page, and says so when it is on the screen (#641) — also after her window has closed
  const brief = useBrief(projectId, open);   // #679: what is relevant now for this user here — for her greeting, and for the top of her window
  const out = place.hidden || typing || open;

  useEffect(() => {
    const look = () => {
      if (document.hidden) return;
      const next = lookUnder(ref.current);
      setPlace((prev) => (prev.hidden === next.hidden && prev.bottom === next.bottom ? prev : next));
      setTyping(isField(document.activeElement));
    };
    look();
    const timer = window.setInterval(look, 400);
    window.addEventListener('resize', look);
    window.addEventListener('scroll', look, { passive: true });
    document.addEventListener('focusin', look);
    document.addEventListener('focusout', look);
    return () => {
      window.clearInterval(timer); window.removeEventListener('resize', look); window.removeEventListener('scroll', look);
      document.removeEventListener('focusin', look); document.removeEventListener('focusout', look);
    };
  }, [pathname]);

  // moving to another page — also with "back" — closes her window
  useEffect(() => { setOpen(false); setAgain(null); }, [pathname]);

  // the greeting: once per entry into a project, a little after the button is really on the screen, for a few seconds
  useEffect(() => {
    if (out) { setHello(false); return undefined; }
    if (greeting.project === projectId) return undefined;
    if (!brief.settled) return undefined;   // #679: the greeting says how many things wait, so it waits until they were read (useBrief gives up after a moment)
    const show = window.setTimeout(() => { greeting.project = projectId; setHello(true); }, HELLO_AFTER_MS);
    return () => window.clearTimeout(show);
  }, [out, projectId, brief.settled]);
  useEffect(() => {
    if (!hello) return undefined;
    const hide = window.setTimeout(() => setHello(false), HELLO_FOR_MS);
    return () => window.clearTimeout(hide);
  }, [hello]);

  const openWindow = () => { setHello(false); setAgain(null); setOpen(true); };
  const openAgain = (sentence) => { setHello(false); setAgain(sentence); setOpen(true); };

  return (
    <>
      <div
        ref={ref}
        data-assistant-button
        className={`fixed z-40 transition-all duration-200 ${out ? 'opacity-0 pointer-events-none translate-y-2' : 'opacity-100'}`}
        style={{ left: EDGE, bottom: `calc(${place.bottom}px + env(safe-area-inset-bottom, 0px))`, direction: 'ltr' }}
      >
        <button
          type="button"
          onClick={openWindow}
          aria-label="ויולה, העוזרת האישית"
          title="ויולה, העוזרת האישית"
          className="block w-14 h-14 p-0 rounded-full bg-white border-2 border-amber-500 overflow-hidden shadow-lg active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
        >
          <img src={VIOLA} alt="" draggable={false} className="block w-full h-full object-cover object-top" />
        </button>
        {hello && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={openWindow}
            className="absolute top-1/2 -translate-y-1/2 bg-white border border-slate-200 rounded-2xl shadow-lg px-3 py-2 text-[13px] leading-snug font-medium text-slate-800 text-right whitespace-nowrap"
            style={{ left: SIZE + 14, direction: 'rtl' }}
          >
            <span className="block">היי, אני ויולה,</span>
            <span className="block">העוזרת האישית שלך.</span>
            <span className="block font-bold">{helloOf(brief.rows) || 'במה אפשר לעזור?'}</span>
            <span className="absolute top-1/2 -mt-1.5 w-3 h-3 rotate-45 bg-white border-l border-b border-slate-200" style={{ left: -6 }} />
          </button>
        )}
      </div>
      {open && <AssistantSheet key={again || ''} projectId={projectId} brief={brief} wrong={again} onWrong={openAgain} onClose={() => { setOpen(false); setAgain(null); }} onGo={go} />}
    </>
  );
};

export default AssistantButton;
