// Tests of #667: the address a person is taken to after login is not the page someone logged out from on purpose.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/intendedPath.test.js
import { keepIntended, leaveOnPurpose, someoneArrived } from '../intendedPath';

const makeStore = () => { const kept = {}; return { kept, getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } }; };
let store;
beforeEach(() => { store = makeStore(); global.sessionStorage = store; someoneArrived(); });
afterEach(() => { delete global.sessionStorage; });

describe('the login wall keeps the address a person asked for', () => {
  test('a link that was opened, or a session that ended on a page: the address and its mark are kept', () => {
    expect(keepIntended('/tasks/t1?src=wa')).toBe(true);
    expect(store.kept).toEqual({ intendedPath: '/tasks/t1?src=wa', deepLinkSource: 'external' });
    expect(keepIntended('/projects/p1/control?workMode=defects#top')).toBe(true);   // the last one asked for is the one kept
    expect(store.kept.intendedPath).toBe('/projects/p1/control?workMode=defects#top');
  });
  test('no address: nothing is kept', () => {
    for (const path of ['', null, undefined]) expect(keepIntended(path)).toBe(false);
    expect(store.kept).toEqual({});
  });
});

describe('a logout on purpose', () => {
  test('what was kept before is forgotten, and the page that is being left is not kept', () => {
    keepIntended('/projects/p1/dashboard');
    leaveOnPurpose();
    expect(store.kept).toEqual({});
    expect(keepIntended('/projects/p1/control?workMode=defects')).toBe(false);   // the wall sees "no user" on the page that is being left
    expect(keepIntended('/projects/p1/control?workMode=defects')).toBe(false);   // and again, when "back" is pressed on the login page
    expect(store.kept).toEqual({});
  });
  test('someone is logged in again: a session of his that ends later is kept as before', () => {
    leaveOnPurpose();
    someoneArrived();
    expect(keepIntended('/projects/p1/tasks?statusChip=open')).toBe(true);
    expect(store.kept).toEqual({ intendedPath: '/projects/p1/tasks?statusChip=open', deepLinkSource: 'external' });
  });
  test('a link that is opened after it: its address is kept', () => {
    leaveOnPurpose();
    expect(keepIntended('/tasks/t9')).toBe(false);
    someoneArrived();   // DeepLinkHandler, when the phone hands the app a link
    expect(keepIntended('/tasks/t9')).toBe(true);
    expect(store.kept.intendedPath).toBe('/tasks/t9');
  });
  test('two logouts in a row change nothing', () => {
    leaveOnPurpose(); leaveOnPurpose();
    expect(keepIntended('/tasks/t1')).toBe(false);
    someoneArrived();
    expect(keepIntended('/tasks/t1')).toBe(true);
  });
});

describe('a browser that gives no storage', () => {
  test('missing: nothing is kept, nothing is thrown', () => {
    delete global.sessionStorage;
    expect(keepIntended('/tasks/t1')).toBe(false);
    expect(() => leaveOnPurpose()).not.toThrow();
    expect(() => someoneArrived()).not.toThrow();
  });
  test('closed (every call throws): nothing is kept, nothing is thrown', () => {
    const boom = () => { throw new Error('closed'); };
    global.sessionStorage = { getItem: boom, setItem: boom, removeItem: boom };
    expect(keepIntended('/tasks/t1')).toBe(false);
    expect(() => leaveOnPurpose()).not.toThrow();
  });
});
