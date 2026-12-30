// Tests of "לא נכון" on a place Viola opened by her own rules (utils/assistantWrongOwn.js): when the button is hers to show, what she remembers
// until her window has opened again, and her question after it — to which page, with no promise to remember and no place of her own offered again.
// The window itself (AssistantSheet.jsx) only calls these functions.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantWrongOwn.test.js
import { answer, teach, TEXT as GO } from '../assistantGo';
import { PAGES } from '../assistantAsk';
import { worthAsking, byModel } from '../assistantModel';
import { ownPlace } from '../assistantFirst';
import { wrongMiss } from '../assistantMiss';
import { ownFor, refuseOwn, ownRefused, afterOwn } from '../assistantWrongOwn';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')] };   // as GET /projects/<id>/hierarchy gives it
const HERE = { pathname: '/projects/P/dashboard', search: '' };
const plain = (text) => answer(text, S, 'P', [], null);   // her own answer when no page is open
const SAID = 'קחי אותי לדף הבטיחות';
const PLACE = plain(SAID);

describe('when "לא נכון" is hers to show', () => {
  test('the sentence led her to a place by her own rules alone: the button is there, and it is about that sentence', () => {
    expect(ownPlace(PLACE)).toBe(true);
    expect(ownFor(PLACE, SAID, null, false)).toBe(SAID);
    expect(ownFor(PLACE, `  ${SAID}\n`, null, false)).toBe(SAID);
  });

  test('a place by the model or by a correction has its own "לא נכון"; a place she leaned on a lesson for has its own button', () => {
    expect(ownFor({ ...PLACE, model: SAID }, SAID, SAID, false)).toBeNull();
    expect(ownFor({ ...PLACE, fix: SAID }, SAID, SAID, false)).toBeNull();
    expect(ownFor(PLACE, SAID, null, true)).toBeNull();
  });

  test('one of her buttons was pressed — there is no sentence she went for: the person chose the place himself', () => {
    for (const nothing of [undefined, null, '', '   ', 5, {}, []]) expect(ownFor(PLACE, nothing, null, false)).toBeNull();
  });

  test('what is not a place has no such button', () => {
    for (const a of [null, undefined, { kind: 'ask', kinds: ['page'] }, { kind: 'say', text: GO.cannot }, { kind: 'draft', url: '/x' }, { kind: 'pick', options: [] }]) expect(ownFor(a, SAID, null, false)).toBeNull();
  });
});

describe('until her window has opened again', () => {
  test('the sentence whose place was refused is known once — and only that sentence', () => {
    refuseOwn(SAID);
    expect(ownRefused(SAID)).toBe(true);
    expect(ownRefused(SAID)).toBe(false);
    refuseOwn(SAID);
    expect(ownRefused('דף התוכניות')).toBe(false);
    expect(ownRefused(SAID)).toBe(false);   // asking about another sentence forgot it: her window opened on something else
  });

  test('what is not a sentence is not kept', () => {
    for (const nothing of [null, undefined, 5, {}]) { refuseOwn(nothing); expect(ownRefused(nothing)).toBe(false); }
    expect(ownRefused(SAID)).toBe(false);
  });
});

describe('her question after it', () => {
  const q = afterOwn(PLACE);

  test('"סליחה, טעיתי." and the pages — no guess, no place of her own, and no promise to remember', () => {
    expect(q).toMatchObject({ kind: 'ask', wrong: true, fixing: false, kinds: ['page'], guess: null, guessPage: null, said: null, buildings: [] });
    expect(worthAsking(q)).toBe(true);
    expect(JSON.stringify(q)).not.toContain(PLACE.url);
  });

  test('a page that is pointed at is opened — the same place its button leads to in any question of hers — and nothing is learned', () => {
    for (const [key] of PAGES) {
      const t = teach(SAID, S, 'P', [], q, { kind: 'page', key }, HERE);
      expect(t.lesson).toBeNull();
      expect(t.learned).toEqual([]);
      expect(t.next.kind).toBe('go');
      expect(t.next.url).toBe(byModel({ kind: 'unknown', text: GO.unknown }, key, 'P').url);
    }
  });

  test('"אף אחד מאלה": she says what she can do meanwhile, and learns nothing', () => {
    const t = teach(SAID, S, 'P', [], q, { kind: 'none' }, HERE);
    expect(t.lesson).toBeNull();
    expect(t.next).toEqual({ kind: 'say', head: null, text: GO.none });
  });

  test('a word her rules did not know when no page is open: her usual question about that word — a lesson there is remembered, as always', () => {
    const word = plain('קחי אותי לזבנג');
    expect(word.kind).toBe('ask');
    const asked = afterOwn(word);
    expect(asked).toMatchObject({ kind: 'ask', wrong: true, fixing: true, said: word.said, guess: null });
    expect(asked.kinds).toEqual(word.kinds);
  });

  test('anything else she would have answered: the pages alone', () => {
    for (const a of [null, undefined, { kind: 'say', text: GO.cannot }, { kind: 'unknown', text: GO.unknown }, { kind: 'pick', options: [] }]) {
      expect(afterOwn(a)).toMatchObject({ kind: 'ask', wrong: true, fixing: false, kinds: ['page'], said: null });
    }
  });
});

describe('the miss of the oversight says by what she went', () => {
  test('her own rules', () => {
    expect(wrongMiss(SAID, PLACE)).toEqual({ kind: 'wrong', text: SAID, did: `היא פתחה לפי החוקים שלה: ${PLACE.where}` });
  });

  test('something she was taught', () => {
    expect(wrongMiss(SAID, { ...PLACE, used: [{ phrase: 'הבטיחות' }] }).did).toBe(`היא פתחה לפי מה שלימדו אותה: ${PLACE.where}`);
    expect(wrongMiss(SAID, { ...PLACE, used: [] }).did).toBe(`היא פתחה לפי החוקים שלה: ${PLACE.where}`);
  });
});
