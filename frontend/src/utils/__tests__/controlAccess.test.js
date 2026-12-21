import { awayFromControl } from '../controlAccess';

// #671 — someone who is not one of the project's managers opened the managers' page (pages/ProjectControlPage.js).
const AS_BEFORE = (projectId) => ({ to: `/projects/${projectId}/tasks`, replace: false, message: 'אין הרשאה למרכז ניהול — הפנייה לליקויים' });

describe('awayFromControl', () => {
  test('a contractor goes to his own first page', () => {
    expect(awayFromControl('contractor', 'p1').to).toBe('/projects');
  });

  test('for a contractor the page of the managers does not stay behind in the history', () => {
    expect(awayFromControl('contractor', 'p1').replace).toBe(true);
  });

  test('a contractor is told the same words as from the dashboard of the managers', () => {
    expect(awayFromControl('contractor', 'p1').message).toBe('אין לך הרשאה למרכז ניהול זה');
  });

  test('the first page of a contractor does not depend on the project', () => {
    expect(awayFromControl('contractor', 'p1')).toEqual(awayFromControl('contractor', 'another-project'));
  });

  test('a viewer goes to the defects list of that project, as before', () => {
    expect(awayFromControl('viewer', 'p1')).toEqual(AS_BEFORE('p1'));
    expect(awayFromControl('viewer', 'p2')).toEqual(AS_BEFORE('p2'));
  });

  test('a role that is missing or unknown is treated as before, not as a contractor', () => {
    for (const role of [undefined, null, '', 'site_manager', 'Contractor', 'contractor ']) {
      expect(awayFromControl(role, 'p1')).toEqual(AS_BEFORE('p1'));
    }
  });
});
