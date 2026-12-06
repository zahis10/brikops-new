// What Viola says while a page she was asked for is on its way (#641). Pure functions, no React, no network.
// The app keeps the page that is open on the screen until the code of the next one has arrived. On a slow connection that takes seconds — and
// until #641 she had already said "פתחתי את …" by then. Now she says it when the page is there (components/assistant/useArrival.js), and until then:
//   nothing, for a moment — a page usually comes at once, and then all she says is "פתחתי את …", as before;
//   "פותחת את …", when it did not;
//   and after a long wait, with it, that the connection is slow.
export const SOON = 400;
export const SLOW = 8000;
export const TEXT = { slow: 'החיבור איטי. הדף עוד נטען.' };
export const opening = (where) => `פותחת את ${where}…`;

// -> what her toast shows `ms` after she set out for the page: null (nothing yet) | { title, description? }
export function waiting(where, ms) {
  if (!(ms >= SOON)) return null;
  return ms >= SLOW ? { title: opening(where), description: TEXT.slow } : { title: opening(where) };
}
