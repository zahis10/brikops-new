// Speaking to Viola (#659) — the part with no React and no device of its own: where she can listen, how one listening runs, and what she says.
// #659c: it listens in ONE kind of place: Chrome — and the browsers built on it (Edge, Samsung Internet) — on a computer and on Android. Not Safari: on
// Zahi's iPad (15.12) Safari's recognition stopped hearing after one listening, and did not come back even after he left the page; Safari on a Mac is the
// same engine. Not on an iPhone or an iPad in any browser: they all run on Safari's engine there. Not in a page opened inside an Android app.
// #660: the store app listens through the phone's own speech recognition (the plugin @capacitor-community/speech-recognition, in an app version
// that has it: listenApp). The page's own recognition is never used inside the store app, even where the page sees one.
// Wherever there is no button nothing is said about speaking (#666: the line about the keyboard's microphone was taken away, from her messages too).
// What is heard goes into her field as text — the same text as a typed sentence, cut to the same length. No sound is kept, and nothing is sent by this
// file: the voice goes only to the speech service of the browser, as it does with the keyboard's microphone.
export const LANG = 'he-IL';
export const FIRST_WORDS_MS = 8000;   // nothing was heard at all: she stops listening by herself
export const QUIET_MS = 6000;         // #659b: after words, this long with no new word: he has finished (Zahi, 15.12: 3 seconds is too short)
export const MAX_LISTEN_MS = 30000;   // one listening is never longer than this
export const END_WAIT_MS = 1500;      // after she asked the browser to stop: how long she waits for it to say that it ended
export const APP_GAP_MS = 1500;       // #660: in the app, the next listening starts no sooner than this after the last one ended (the phone must let it go)
export const APP_LAST_MS = 800;       // #660: the phone ended a listening by itself: how long she waits for its last words
export const SETTLE_MS = 150;         // #660: after the phone's last words, before she answers

export const VOICE = {
  idle: 'לחץ על המיקרופון ודבר.',
  listening: 'מקשיבה… כשתסיים, לחץ על הריבוע.',
  noMic: 'אין לי גישה למיקרופון. צריך לאשר אותה בדפדפן או בהגדרות הטלפון. אפשר גם לכתוב.',
  noSpeech: 'לא שמעתי. לחץ שוב ודבר.',
  failed: 'זיהוי הדיבור לא זמין כרגע. אפשר לכתוב.',
  start: 'דיבור',
  stop: 'סיום הדיבור',
};

const APPLE_PHONE = /iPad|iPhone|iPod/;
const CHROMIUM = /Chrom(?:e|ium)\/\d/;   // Chrome, and the browsers built on it
const IN_APP = /; wv\)/;                 // a page opened inside an Android app
// an iPhone or an iPad (an iPad may present itself as a Mac — then it is the touch screen that tells)
export const appleTouch = (ua, touchPoints) => APPLE_PHONE.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

// 'web' or 'app' where she can listen, null where she cannot. `native` = the store app; `plugin` = this version of the app has the phone's speech
// recognition (#660; an older version does not: no button); `recognition` = the browser has a recognition object.
export const engineOf = ({ native, plugin, recognition, ua, touchPoints }) => {
  if (native) return plugin ? 'app' : null;
  if (!recognition) return null;
  const u = String(ua || '');
  if (appleTouch(u, Number(touchPoints) || 0) || !CHROMIUM.test(u) || IN_APP.test(u)) return null;
  return 'web';
};

// what was heard, as a sentence for her field: one line, spaces collapsed, cut to `max`
export const spoken = (words, max) => String(words || '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

// the words of a result event of the browser, as one text: the best alternative of every result, in order. Browsers hand them over in two ways — as
// parts that follow each other (a result for each phrase), or as the whole text again (Safari, Chrome on Android): a result that repeats or extends
// the one before it takes its place, instead of being added after it.
export const wordsOf = (results) => Array.from(results || []).reduce((parts, r) => {
  const said = r && r[0] && typeof r[0].transcript === 'string' ? r[0].transcript.trim() : '';
  const last = parts.length ? parts[parts.length - 1] : null;
  if (!said || (last !== null && last.startsWith(said))) return parts;
  if (last !== null && said.startsWith(last)) parts[parts.length - 1] = said; else parts.push(said);
  return parts;
}, []).join(' ');

// what she says when listening ended with nothing. 'aborted' = the browser itself stopped it (the page was left, a call came in): she says nothing.
export const problemOf = (code) => {
  if (!code || code === 'aborted') return null;
  if (code === 'not-allowed' || code === 'service-not-allowed') return VOICE.noMic;
  if (code === 'no-speech') return VOICE.noSpeech;
  return VOICE.failed;
};

// One listening with the browser's own recognition (`Recognition` = window.SpeechRecognition || window.webkitSpeechRecognition).
// #659b: she keeps the listening herself, and the browser is asked to listen on (continuous). Asked for one sentence, Safari said that it ended at its
// first guess — in the middle of a word — and went on holding the microphone, so that the next listening heard nothing (Zahi's iPad, 15.12).
// It ends when he presses the square; after QUIET_MS with no new word; after FIRST_WORDS_MS when nothing was heard at all; after MAX_LISTEN_MS at most;
// or when the browser itself ends it. When she ends it and the browser does not say that it ended, its listening is aborted: the microphone is let go.
// onWords(words) — what was heard so far, every time it changes.
// end(words, code) is called exactly once, whatever the browser does: with what was heard and null — she answers it; or with '' and the reason —
// she answers nothing (what was already heard stays in her field, for the person to send or to fix).
// The handle: stop() — what was heard so far counts; abort() — her window was closed: `end` is not called at all.
export const listenWeb = (Recognition, { max, onWords, end }) => {
  let over = false, closed = false, ended = false, words = '', failed = null, r = null;
  const t = { first: null, quiet: null, cap: null, wait: null };
  const finish = (code) => {
    if (over) return;
    over = true;
    clearTimeout(t.first); clearTimeout(t.quiet); clearTimeout(t.cap); clearTimeout(t.wait);
    if (r && !ended) { try { r.abort(); } catch (e) { /* it had already stopped */ } }
    if (closed) return;
    if (code) end('', code); else if (words) end(words, null); else end('', 'no-speech');
  };
  const stop = () => {
    if (over || t.wait) return;
    clearTimeout(t.quiet); t.quiet = null;
    try { r.stop(); } catch (e) { finish(null); return; }
    t.wait = setTimeout(() => finish(null), END_WAIT_MS);   // a browser that never says that it ended
  };
  try {
    r = new Recognition();
    r.lang = LANG; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      if (over) return;
      const heard = spoken(wordsOf(e && e.results), max);
      if (!heard || heard === words) return;
      words = heard;
      clearTimeout(t.first); t.first = null;
      clearTimeout(t.quiet); t.quiet = t.wait ? null : setTimeout(stop, QUIET_MS);
      onWords(words);
    };
    r.onerror = (e) => { failed = (e && e.error) || 'failed'; };
    r.onend = () => { ended = true; finish(failed === 'no-speech' ? null : failed); };   // silence: what was heard (if anything) still counts
    r.start();
    t.first = setTimeout(stop, FIRST_WORDS_MS);
    t.cap = setTimeout(stop, MAX_LISTEN_MS);
  } catch (e) {
    finish('failed');
  }
  return {
    stop,
    abort: () => { if (over) return; closed = true; finish(null); },
  };
};

// #660 — what the phone heard so far. It hands over the whole text again each time; when, after a pause, it starts over with a new part, the part
// before is kept: a text that is shorter than the one before (of three words or more) and does not start with the same word is a new part.
const wordList = (text) => String(text || '').trim().split(/\s+/).filter(Boolean);
export const nextPart = (parts, said) => {
  const kept = (parts && parts.kept) || '', current = (parts && parts.current) || '', now = String(said || '').trim();
  if (!now) return { kept, current };
  const a = wordList(current), b = wordList(now);
  if (a.length >= 3 && b.length < a.length && b[0] !== a[0]) return { kept: `${kept} ${current}`.trim(), current: now };
  return { kept, current: now };
};
export const textOf = (parts) => `${(parts && parts.kept) || ''} ${(parts && parts.current) || ''}`.trim();

// #660 — one listening in the store app, through the phone's own speech recognition (`Plugin` = registerPlugin('SpeechRecognition')).
// The same promise as listenWeb: words as they are heard; she ends it (the square, QUIET_MS, FIRST_WORDS_MS, MAX_LISTEN_MS) or the phone does; end is
// called exactly once; abort() is silent. On the first press the phone asks for speech recognition and for the microphone; a "no" is the noMic line.
// Learned from Safari (15.12): the phone lets the microphone go only some time after a listening ended, and a listening started before that can hear
// nothing — so the next one starts no sooner than APP_GAP_MS after the last one ended; and she stops the phone when she ends a listening.
let lastEnd = 0;
export const listenApp = (Plugin, { max, onWords, end }) => {
  let over = false, closed = false, stopping = false, started = false, words = '', parts = { kept: '', current: '' };
  const t = { begin: null, first: null, quiet: null, cap: null, wait: null, settle: null };
  const quietly = (fn) => { try { const r = fn(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* the phone has already let it go */ } };
  const finish = (code) => {
    if (over) return;
    over = true;
    Object.values(t).forEach((x) => clearTimeout(x));
    lastEnd = Date.now();
    if (started && !stopping) quietly(() => Plugin.stop());   // the microphone is let go
    quietly(() => Plugin.removeAllListeners());
    if (closed) return;
    if (code) end('', code); else if (words) end(words, null); else end('', 'no-speech');
  };
  const settle = (ms) => { clearTimeout(t.settle); t.settle = setTimeout(() => finish(null), ms); };
  const stop = () => {
    if (over || stopping) return;
    stopping = true;
    clearTimeout(t.quiet); t.quiet = null;
    if (!started) { finish(null); return; }
    quietly(() => Plugin.stop());
    t.wait = setTimeout(() => finish(null), END_WAIT_MS);   // a phone that never hands over its last words
  };
  const heard = (e) => {
    if (over) return;
    if (stopping) settle(SETTLE_MS);   // the phone's last words, after the end: she answers right after them
    parts = nextPart(parts, e && Array.isArray(e.matches) ? e.matches[0] : '');
    const now = spoken(textOf(parts), max);
    if (!now || now === words) return;
    words = now;
    clearTimeout(t.first); t.first = null;
    clearTimeout(t.quiet); t.quiet = stopping ? null : setTimeout(stop, QUIET_MS);
    onWords(words);
  };
  const state = (e) => {
    if (over || !e || e.status !== 'stopped' || stopping) return;
    stopping = true;   // the phone ended it by itself: its last words may still come
    clearTimeout(t.quiet); t.quiet = null;
    settle(APP_LAST_MS);
  };
  const begin = async () => {
    try {
      const has = await Plugin.checkPermissions();
      if (over) return;
      if (!has || has.speechRecognition !== 'granted') {
        const asked = await Plugin.requestPermissions();
        if (over) return;
        if (!asked || asked.speechRecognition !== 'granted') { finish('not-allowed'); return; }
      }
      await Plugin.addListener('partialResults', heard);
      await Plugin.addListener('listeningState', state);
      if (over) return;
      await Plugin.start({ language: LANG, maxResults: 1, partialResults: true, popup: false });
      started = true;
      if (over) { quietly(() => Plugin.stop()); return; }
      t.first = setTimeout(stop, FIRST_WORDS_MS);
      t.cap = setTimeout(stop, MAX_LISTEN_MS);
    } catch (e) {
      finish(/permission|denied|not allowed/i.test(String((e && e.message) || e)) ? 'not-allowed' : 'failed');   // a microphone in use elsewhere is "failed"
    }
  };
  t.begin = setTimeout(begin, Math.max(0, lastEnd + APP_GAP_MS - Date.now()));
  return { stop, abort: () => { if (over) return; closed = true; finish(null); } };
};
