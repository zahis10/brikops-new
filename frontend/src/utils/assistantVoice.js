// Speaking to Viola (#659) — the part with no React and no device of its own: where she can listen, how one listening runs, and what she says.
// This batch listens in ONE kind of place: a browser that has speech recognition of its own — Safari on an iPhone or an iPad, Chrome on Android and
// on a computer. The store app shows no microphone yet: there it is the app itself that must ask the phone for the microphone, and that comes with an
// app version of its own (a later batch). The page's own recognition is never used inside the store app, even where the page sees one.
// On an iPhone or an iPad only Safari itself can listen: the other browsers there (Chrome, Firefox, Edge, the Google app, a page opened inside another
// app) show the same recognition object and are then refused the phone's speech service. They get no button.
// Wherever there is no button, the line about the keyboard's microphone stays as it is today.
// What is heard goes into her field as text — the same text as a typed sentence, cut to the same length. No sound is kept, and nothing is sent by this
// file: the voice goes only to the speech service of the browser, as it does with the keyboard's microphone.
export const LANG = 'he-IL';
export const FIRST_WORDS_MS = 8000;   // nothing was heard at all: she stops listening by herself
export const MAX_LISTEN_MS = 30000;   // one listening is never longer than this
export const END_WAIT_MS = 1500;      // after she asked the browser to stop: how long she waits for it to say that it ended

export const VOICE = {
  idle: 'לחץ על המיקרופון ודבר.',
  listening: 'מקשיבה… כשתסיים, לחץ על הריבוע.',
  noMic: 'אין לי גישה למיקרופון. צריך לאשר אותה בדפדפן או בהגדרות הטלפון. אפשר גם לכתוב.',
  noSpeech: 'לא שמעתי. לחץ שוב ודבר.',
  failed: 'זיהוי הדיבור לא זמין כרגע. אפשר לכתוב, או להכתיב עם המיקרופון של המקלדת.',
  start: 'דיבור',
  stop: 'סיום הדיבור',
};

const APPLE_PHONE = /iPad|iPhone|iPod/;
const OTHER_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|YaBrowser|FBAN|FBAV|Instagram/;
// an iPhone or an iPad (an iPad may present itself as a Mac — then it is the touch screen that tells)
export const appleTouch = (ua, touchPoints) => APPLE_PHONE.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

// 'web' where she can listen, null where she cannot. `native` = the store app; `recognition` = the browser has a recognition object.
export const engineOf = ({ native, recognition, ua, touchPoints }) => {
  if (native || !recognition) return null;
  const u = String(ua || '');
  if (appleTouch(u, Number(touchPoints) || 0) && (OTHER_BROWSER.test(u) || !/Version\/\S/.test(u) || !/Safari\/\S/.test(u))) return null;
  return 'web';
};

// what was heard, as a sentence for her field: one line, spaces collapsed, cut to `max`
export const spoken = (words, max) => String(words || '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

// the words of a result event of the browser, in order: the best alternative of every result
export const wordsOf = (results) => Array.from(results || []).map((r) => (r && r[0] && typeof r[0].transcript === 'string' ? r[0].transcript : '')).join(' ');

// what she says when listening ended with nothing. 'aborted' = the browser itself stopped it (the page was left, a call came in): she says nothing.
export const problemOf = (code) => {
  if (!code || code === 'aborted') return null;
  if (code === 'not-allowed' || code === 'service-not-allowed') return VOICE.noMic;
  if (code === 'no-speech') return VOICE.noSpeech;
  return VOICE.failed;
};

// One listening with the browser's own recognition (`Recognition` = window.SpeechRecognition || window.webkitSpeechRecognition).
// One sentence: the browser stops by itself when the speaker stops. onWords(words) — what was heard so far, every time it grows.
// end(words, code) is called exactly once, whatever the browser does: with what was heard and null — she answers it; or with '' and the reason —
// she answers nothing (what was already heard stays in her field, for the person to send or to fix).
// The handle: stop() — what was heard so far counts; abort() — her window was closed: `end` is not called at all.
export const listenWeb = (Recognition, { max, onWords, end }) => {
  let over = false, closed = false, words = '', failed = null, r = null;
  const t = { first: null, cap: null, wait: null };
  const finish = (code) => {
    if (over) return;
    over = true;
    clearTimeout(t.first); clearTimeout(t.cap); clearTimeout(t.wait);
    if (closed) return;
    if (code) end('', code); else if (words) end(words, null); else end('', 'no-speech');
  };
  const stop = () => {
    if (over) return;
    try { r.stop(); } catch (e) { finish(null); return; }
    if (!t.wait) t.wait = setTimeout(() => finish(null), END_WAIT_MS);   // a browser that never says that it ended
  };
  try {
    r = new Recognition();
    r.lang = LANG; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onresult = (e) => {
      if (over) return;
      const heard = spoken(wordsOf(e && e.results), max);
      if (!heard) return;
      words = heard;
      clearTimeout(t.first); t.first = null;
      onWords(words);
    };
    r.onerror = (e) => { failed = (e && e.error) || 'failed'; };
    r.onend = () => finish(failed === 'no-speech' ? null : failed);   // silence: what was heard (if anything) still counts
    r.start();
    t.first = setTimeout(stop, FIRST_WORDS_MS);
    t.cap = setTimeout(stop, MAX_LISTEN_MS);
  } catch (e) {
    finish('failed');
  }
  return {
    stop,
    abort: () => { if (over) return; closed = true; finish(null); try { r.abort(); } catch (e) { /* it had already stopped */ } },
  };
};
