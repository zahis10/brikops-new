import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, Mic, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { projectService } from '../../services/api';
import { answer, examples, teach, MAX_TEXT } from '../../utils/assistantGo';
import { learnedText, usedText } from '../../utils/assistantAsk';
import { readNotebook, keepLesson, dropLessons } from '../../utils/assistantNotebook';
import { mayAsk, worthAsking, byModel, THINKING } from '../../utils/assistantModel';
import { understand } from '../../services/assistantUnderstandService';
import AssistantReply from './AssistantReply';
import VIOLA from './violaPicture';

// Viola's window: one field. The manager writes — or dictates with the keyboard's microphone — where he wants to go, and she takes him there.
// Going to a page happens at once (nothing is created). When she could not place a word she asks what it is, and what she is told she remembers
// (her notebook, assistantNotebook.js); what she cannot do yet she says.
// She is told which page is open (its address): on the list of the project's defects, what is said goes on top of the filter that list already shows.
// When her own rules did not understand, the AI model is asked which page was meant (assistantModel.js) — for the users it is turned on for; with no answer she goes on by herself.
const AssistantSheet = ({ projectId, onClose, onGo }) => {
  const { pathname, search } = useLocation();
  const here = { pathname, search };
  const { user } = useAuth();
  const userId = user ? user.id : null;
  const frame = useRef(null);
  const field = useRef(null);
  const loading = useRef(null);
  const [structure, setStructure] = useState(undefined);   // undefined = still loading; null = could not be loaded
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);   // the model is being asked
  const [learned, setLearned] = useState(() => readNotebook(userId, projectId));   // what she was taught before
  const taught = useRef([]);                                                        // what she was taught just now, while this sentence was open

  // the buildings, floors and apartments of the project — the same request the project page makes (and caches)
  useEffect(() => {
    let alive = true;
    loading.current = projectService.getHierarchy(projectId).then((data) => data || null, () => null);
    loading.current.then((data) => { if (alive) setStructure(data); });
    return () => { alive = false; };
  }, [projectId]);

  // The window always sits inside the part of the screen that is really visible — above the keyboard when it is open
  // (the same way the photo editor does it: the frame follows the visual viewport).
  const fit = useCallback(() => {
    const el = frame.current, vv = window.visualViewport;
    if (!el || !vv) return;
    el.style.height = vv.height + 'px';
    el.style.transform = 'translateY(' + vv.offsetTop + 'px)';
  }, []);
  const setFrame = useCallback((el) => { frame.current = el; fit(); }, [fit]);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [fit]);

  // She goes, and says where she went — when the page is on the screen (#641: onGo is useArrival's). When she has just been taught, or leaned on something she was taught before, she says that too —
  // with one button that makes her forget it (a wrong lesson must never be a trap).
  const go = (a) => {
    const fresh = taught.current; taught.current = [];
    const phrases = fresh.length ? fresh.map((l) => l.phrase) : (a.used || []);
    const said = fresh.length ? learnedText(fresh, structure && Array.isArray(structure.buildings) ? structure.buildings : []) : usedText(a.used);
    const description = [a.note, said].filter(Boolean).join('. ');
    onClose();
    if (!phrases.length) { onGo(a.url, a.where, 'פתחתי את ' + a.where, description ? { description } : undefined); return; }
    onGo(a.url, a.where, 'פתחתי את ' + a.where, { description, duration: fresh.length ? 9000 : 6000, action: { label: fresh.length ? 'ביטול' : 'לא נכון', onClick: () => { dropLessons(userId, projectId, phrases); toast('שכחתי. בפעם הבאה אשאל שוב.'); } } });
  };
  // an answer with buttons has to be seen whole: the keyboard closes
  const show = (a) => { setReply(a); if ((a.kind === 'ask' || a.kind === 'pick' || a.kind === 'help') && frame.current) frame.current.focus(); };
  const send = async () => {
    const said = text.trim();
    if (!said || busy) return;
    setBusy(true);
    const known = structure === undefined ? await loading.current : structure;
    const a = answer(said, known, projectId, learned, here);
    let to = null;
    if (mayAsk(user) && worthAsking(a)) {
      setThinking(true);
      const key = await understand(said);
      if (!field.current) return;                                            // her window was closed meanwhile: nothing happens
      setThinking(false);
      if (field.current.value.trim() !== said) { setBusy(false); return; }   // the sentence was changed meanwhile: the answer to the old one is dropped
      to = byModel(a, key, projectId);
    }
    setBusy(false);
    if (to) go(to); else if (a.kind === 'go') go(a); else show(a);
  };
  // the manager answered her question: she learns from it (when what he said can be a lesson), and goes on — to the page, or to her next question
  const answered = (choice) => {
    const t = teach(text.trim(), structure || null, projectId, learned, reply, choice, here);
    if (t.lesson) { taught.current.push(t.lesson); setLearned(t.learned); keepLesson(userId, projectId, t.lesson); }
    if (t.next.kind === 'go') go(t.next); else show(t.next);
  };
  const pickExample = (sentence) => { setText(sentence); setReply(null); if (field.current) field.current.focus(); };
  // on a phone the keyboard should open only when the field is touched; with a mouse the field is ready at once
  const firstFocus = (e) => {
    const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    if (!touch && field.current) { e.preventDefault(); field.current.focus(); }
    else if (frame.current) { e.preventDefault(); frame.current.focus(); }
  };

  const tries = examples(structure, projectId, here);
  const asking = !!reply && (reply.kind === 'ask' || reply.kind === 'pick');   // her question is open: the answer is one of her buttons (or a new sentence)
  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/50" />
        <Dialog.Content
          ref={setFrame}
          data-assistant-window
          onOpenAutoFocus={firstFocus}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
          className="fixed inset-x-0 top-0 z-50 flex h-full flex-col justify-end outline-none"
        >
          <div className="relative mx-auto w-full max-w-md max-h-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300" aria-hidden="true" />
            <Dialog.Close asChild>
              <button type="button" aria-label="סגירה" className="absolute left-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>

            <div className="flex items-end gap-3 border-b border-slate-200 px-4 pt-2">
              <img src={VIOLA} alt="" draggable={false} className="block shrink-0" style={{ width: 104 }} />
              <div className="min-w-0 flex-1 self-center pb-3">
                <p className="pl-9 text-xs text-slate-500"><span className="font-bold text-amber-600">ויולה</span> · העוזרת של BrikOps</p>
                <Dialog.Title className="mt-0.5 text-2xl font-bold text-slate-900">מה צריך?</Dialog.Title>
                <Dialog.Description className="mt-1 text-sm leading-snug text-slate-600">אמור או כתוב לאן, ואני מעבירה אותך.</Dialog.Description>
              </div>
            </div>

            <div className="space-y-3 px-4 pb-4 pt-4">
              <div>
                <textarea
                  ref={field}
                  rows={2}
                  maxLength={MAX_TEXT}
                  value={text}
                  onChange={(e) => { setText(e.target.value); setReply(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  enterKeyHint="go"
                  aria-label="מה צריך?"
                  placeholder={`למשל: ${tries[1]}`}
                  className="block w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
                />
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  אפשר גם להכתיב, עם המיקרופון של המקלדת.
                </p>
              </div>

              {reply && <AssistantReply reply={reply} onGo={go} onAnswer={answered} onTry={pickExample} />}

              {!asking && (
                <>
                  <div hidden={!!reply && reply.kind === 'help'}>
                    <p className="mb-1.5 text-xs text-slate-500">אפשר למשל:</p>
                    <div className="flex flex-wrap gap-2">
                      {tries.map((sentence) => (
                        <button key={sentence} type="button" onClick={() => pickExample(sentence)} className="min-h-[44px] rounded-full border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-700 hover:bg-slate-100">
                          {sentence}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={send}
                    disabled={!text.trim() || busy}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-semibold text-white hover:bg-amber-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {thinking ? THINKING : 'המשך'}
                  </button>
                </>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default AssistantSheet;
