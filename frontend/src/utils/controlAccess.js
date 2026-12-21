// Someone who belongs to the project, but is not one of its managers, opened the managers' page (pages/ProjectControlPage.js): where he is sent, and what he
// is told. A contractor goes to his own first page, the same as from the managers' dashboard (pages/ProjectDashboardPage.js), and the managers' page does not
// stay behind him in the browser's history. Anyone else (a viewer) goes to the project's defects list, as before.
export function awayFromControl(projectRole, projectId) {
  if (projectRole === 'contractor') {
    return { to: '/projects', replace: true, message: 'אין לך הרשאה למרכז ניהול זה' };
  }
  return { to: `/projects/${projectId}/tasks`, replace: false, message: 'אין הרשאה למרכז ניהול — הפנייה לליקויים' };
}
