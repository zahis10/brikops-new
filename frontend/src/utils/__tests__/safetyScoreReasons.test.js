// What lowers the safety score (#678b): the words and the numbers of the four rows under the score (utils/safetyScoreReasons.js).
import { pointsText, pointsLine, share, defectsWhy, tasksWhy, trainingWhy, incidentsWhy, reasons } from '../safetyScoreReasons';

describe('the points', () => {
  test('a whole number as it is, a half with one digit', () => {
    expect(pointsText(39)).toBe('39');
    expect(pointsText(39.0)).toBe('39');
    expect(pointsText(1.5)).toBe('1.5');
    expect(pointsText(4.25)).toBe('4.3');
    [0, -3, '7', null, undefined, NaN, Infinity].forEach((bad) => expect(pointsText(bad)).toBe('0'));
  });
  test('what went down, out of the most the part can take', () => {
    expect(pointsLine(39, 40)).toBe('ירדו 39 נקודות מתוך 40');
    expect(pointsLine(40, 40)).toBe('ירדו 40 נקודות מתוך 40');
    expect(pointsLine(4.5, 25)).toBe('ירדו 4.5 נקודות מתוך 25');
    expect(pointsLine(1.5, 25)).toBe('ירדו 1.5 נקודות מתוך 25');
    expect(pointsLine(2, 25)).toBe('ירדו 2 נקודות מתוך 25');
    expect(pointsLine(1, 15)).toBe('ירדה נקודה אחת מתוך 15');
    expect(pointsLine(7, undefined)).toBe('ירדו 7 נקודות');
    expect(pointsLine(7, 0)).toBe('ירדו 7 נקודות');
    expect(pointsLine(1, 0)).toBe('ירדה נקודה אחת');
    [[0, 15], [0, 0], [undefined, 40], [-2, 40], ['3', 40]].forEach(([p, m]) => expect(pointsLine(p, m)).toBe('לא ירדו נקודות'));
  });
  test('the width of the bar', () => {
    expect(share(20, 40)).toBe(50);
    expect(share(40, 40)).toBe(100);
    expect(share(55, 40)).toBe(100);
    expect(share(0, 40)).toBe(0);
    [[5, 0], [5, undefined], [null, 40], ['5', 40], [-5, 40]].forEach(([p, m]) => expect(share(p, m)).toBe(0));
  });
});

describe('the open defects', () => {
  test('none', () => {
    [undefined, null, {}, { sev3: 0, sev2: 0, sev1: 0 }, 'x', { sev3: '2' }].forEach((c) => expect(defectsWhy(c, { total: 3 })).toBe('אין ליקויים פתוחים.'));
  });
  test('how many, and how many of them are severe', () => {
    expect(defectsWhy({ sev3: 0, sev2: 1, sev1: 0 })).toBe('ליקוי אחד פתוח.');
    expect(defectsWhy({ sev3: 1, sev2: 0, sev1: 0 })).toBe('ליקוי אחד פתוח, והוא חמור.');
    expect(defectsWhy({ sev3: 0, sev2: 2, sev1: 2 })).toBe('4 ליקויים פתוחים.');
    expect(defectsWhy({ sev3: 1, sev2: 2, sev1: 2 })).toBe('5 ליקויים פתוחים, מהם אחד חמור.');
    expect(defectsWhy({ sev3: 3, sev2: 1, sev1: 2 })).toBe('6 ליקויים פתוחים, מהם 3 חמורים.');
    expect(defectsWhy({ sev3: 2, sev2: 0, sev1: 0 })).toBe('2 ליקויים פתוחים, כולם חמורים.');
  });
  test('how many of them are regular defects that are marked', () => {
    expect(defectsWhy({ sev3: 3, sev2: 1, sev1: 2 }, { sev3: 1, sev2: 1, sev1: 0, total: 2 })).toBe('6 ליקויים פתוחים, מהם 3 חמורים. 2 מהם ליקויים רגילים שסומנו "בטיחות".');
    expect(defectsWhy({ sev3: 0, sev2: 2, sev1: 2 }, { total: 1 })).toBe('4 ליקויים פתוחים. אחד מהם ליקוי רגיל שסומן "בטיחות".');
    expect(defectsWhy({ sev3: 1, sev2: 1, sev1: 0 }, { total: 2 })).toBe('2 ליקויים פתוחים, מהם אחד חמור. כולם ליקויים רגילים שסומנו "בטיחות".');
    expect(defectsWhy({ sev3: 0, sev2: 0, sev1: 1 }, { total: 1 })).toBe('ליקוי אחד פתוח. זה ליקוי רגיל שסומן "בטיחות".');
    expect(defectsWhy({ sev3: 1, sev2: 0, sev1: 0 }, { total: 1 })).toBe('ליקוי אחד פתוח, והוא חמור. זה ליקוי רגיל שסומן "בטיחות".');
  });
  test('a server that does not say how many are marked, or says nonsense: nothing is said about them', () => {
    [undefined, null, {}, { total: 0 }, { total: -1 }, { total: '2' }, { total: 1.5 }, 'x'].forEach((f) => expect(defectsWhy({ sev3: 0, sev2: 2, sev1: 2 }, f)).toBe('4 ליקויים פתוחים.'));
    expect(defectsWhy({ sev3: 0, sev2: 1, sev1: 1 }, { total: 9 })).toBe('2 ליקויים פתוחים. כולם ליקויים רגילים שסומנו "בטיחות".');   // never more than there are
  });
});

describe('the three other parts', () => {
  test('the overdue tasks', () => {
    expect(tasksWhy({ total: 0 })).toBe('אין משימות באיחור.');
    expect(tasksWhy({ total: 1 })).toBe('משימה אחת באיחור.');
    expect(tasksWhy({ total: 4 })).toBe('4 משימות באיחור.');
    [undefined, null, {}, { total: '3' }, 'x'].forEach((bad) => expect(tasksWhy(bad)).toBe('אין משימות באיחור.'));
  });
  test('the trainings', () => {
    expect(trainingWhy(0, 0)).toBe('אין הדרכות חסרות.');
    expect(trainingWhy(1, 0)).toBe('עובד אחד בלי שום הדרכה.');
    expect(trainingWhy(3, 0)).toBe('3 עובדים בלי שום הדרכה.');
    expect(trainingWhy(0, 1)).toBe('לעובד אחד חסרה הדרכת חובה בתוקף.');
    expect(trainingWhy(0, 2)).toBe('ל-2 עובדים חסרה הדרכת חובה בתוקף.');
    expect(trainingWhy(1, 1)).toBe('עובד אחד בלי שום הדרכה, ולעובד אחד חסרה הדרכת חובה בתוקף.');
    expect(trainingWhy(2, 3)).toBe('2 עובדים בלי שום הדרכה, ול-3 עובדים חסרה הדרכת חובה בתוקף.');
    [[undefined, undefined], [null, '2'], [-1, 1.5]].forEach(([w, m]) => expect(trainingWhy(w, m)).toBe('אין הדרכות חסרות.'));
  });
  test('the incidents', () => {
    expect(incidentsWhy({ total: 0 })).toBe('אין אירועים ב-90 הימים האחרונים.');
    expect(incidentsWhy({ total: 1 })).toBe('אירוע אחד ב-90 הימים האחרונים.');
    expect(incidentsWhy({ total: 2 })).toBe('2 אירועים ב-90 הימים האחרונים.');
    [undefined, null, {}, 'x'].forEach((bad) => expect(incidentsWhy(bad)).toBe('אין אירועים ב-90 הימים האחרונים.'));
  });
});

describe('the four rows', () => {
  const breakdown = {
    doc_penalty: 39, task_penalty: 3, training_penalty: 5, incident_penalty: 0,
    doc_counts: { sev3: 3, sev2: 1, sev1: 2 }, flagged_task_counts: { sev3: 1, sev2: 1, sev1: 0, total: 2 },
    overdue_task_counts: { sev3: 0, sev2: 1, sev1: 0, total: 1 }, workers_with_expired_training: 0, workers_without_training: 1, total_workers: 12,
    incidents_last_90d: { injury: 0, property_damage: 0, near_miss: 0, total: 0 }, caps: { doc_max: 40, task_max: 25, training_max: 20, incident_max: 15 },
  };
  test('in the order of the page, each with its points, its tab and its line', () => {
    expect(reasons(breakdown)).toEqual([
      { key: 'defects', label: 'ליקויים פתוחים', tab: 'documents', color: 'bg-red-500', points: 39, max: 40, why: '6 ליקויים פתוחים, מהם 3 חמורים. 2 מהם ליקויים רגילים שסומנו "בטיחות".' },
      { key: 'tasks', label: 'משימות באיחור', tab: 'tasks', color: 'bg-amber-500', points: 3, max: 25, why: 'משימה אחת באיחור.' },
      { key: 'training', label: 'הדרכות', tab: 'workers', color: 'bg-blue-500', points: 5, max: 20, why: 'עובד אחד בלי שום הדרכה.' },
      { key: 'incidents', label: 'אירועים', tab: 'incidents', color: 'bg-fuchsia-500', points: 0, max: 15, why: 'אין אירועים ב-90 הימים האחרונים.' },
    ]);
  });
  test('a score that did not come: four quiet rows, and nothing breaks', () => {
    [undefined, null, {}, 'x', 5].forEach((bad) => {
      const rows = reasons(bad);
      expect(rows.map((r) => r.key)).toEqual(['defects', 'tasks', 'training', 'incidents']);
      expect(rows.map((r) => r.points)).toEqual([0, 0, 0, 0]);
      expect(rows.map((r) => r.max)).toEqual([0, 0, 0, 0]);
      expect(rows.map((r) => r.why)).toEqual(['אין ליקויים פתוחים.', 'אין משימות באיחור.', 'אין הדרכות חסרות.', 'אין אירועים ב-90 הימים האחרונים.']);
    });
  });
  test('the tabs are tabs of the safety page', () => {
    reasons(breakdown).forEach((r) => expect(['documents', 'tasks', 'workers', 'incidents'].includes(r.tab)).toBe(true));
  });
});
