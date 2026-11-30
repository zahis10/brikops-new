// The number of a defect: the one the server gives every defect of a project, in the order
// they were opened (1, 2, 3 ...). The same number goes out to the contractor in the WhatsApp
// message ("#12") and is printed in the PDF reports, so the app shows it in exactly that form.

// "#12", or "" for a defect that has no number.
export function defectNumber(task) {
  const n = task ? task.display_number : null;
  return Number.isInteger(n) && n > 0 ? `#${n}` : '';
}

// Does the text typed in a search box point at this defect's number? "12" and "#12" both do.
export function matchesDefectNumber(task, query) {
  const typed = /^#?\s*(\d+)$/.exec(String(query == null ? '' : query).trim());
  if (!typed || !task) return false;
  return Number.isInteger(task.display_number) && task.display_number > 0 && task.display_number === Number(typed[1]);
}
