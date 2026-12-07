// A company in the list of all the project's defects (#646). That list (ProjectTasksPage, /projects/<id>/tasks) can be narrowed to the defects of one
// company of the project: ?company=<id> in its address. The id goes to the server as it is (GET /tasks?company_id=…) — the server decides what the
// user may see — and the name that is shown comes from the companies of the project (GET /projects/<id>/companies).
// Pure functions, shared by the page (hooks/useTaskCompany.js) and by Viola (assistantHere.js, AssistantSheet.jsx), so that both name a company with the same words.
const MAX = 300;      // companies of one project that are read
const MAX_ID = 100;   // … and the longest id a company may have
export const UNNAMED = 'חברה';   // a company whose name is not known (yet): how the page and Viola call it
const LOOKS_LIKE_ID = /^[A-Za-z0-9_-]{1,64}$/;   // the ids the server gives are uuids
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// The legal ending of a company's name — "בע״מ", "ושות׳", "Ltd" — however it is written: with any quote mark (בע"מ, בע״מ, בע''מ), with none (בעמ), with dots,
// in brackets, in any case. One rule for the names the server gives and for the words a person types (#647).
const LEGAL = new Set(['בעמ', 'בעם', 'ושות', 'ltd']);
export const isLegalEnding = (word) => typeof word === 'string' && LEGAL.has(word.toLowerCase().replace(/["'`׳״”“’‘.,()[\]]/g, ''));
// the name of a company as people say it: without its legal ending and without a year in brackets
const spoken = (name) => name.replace(/\(\s*\d{4}\s*\)/g, ' ').split(/\s+/).filter((w) => w && !isLegalEnding(w)).join(' ') || name;

// The companies of the project as the server gives them -> [{ id, name, label, trade, contact_name }]: only what is needed to recognize a company in a
// sentence (name = as people say it, contact_name) and to name it (label = its name as it is written in the app). Phone numbers and e-mail addresses
// are not kept. Anything that is not a company with an id and a name is dropped.
export function companiesOf(list) {
  const out = [], seen = new Set();
  for (const c of Array.isArray(list) ? list.slice(0, MAX) : []) {
    const id = c && typeof c.id === 'string' && c.id.length <= MAX_ID ? c.id : '', name = text(c && c.name, 80);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id); out.push({ id, name: spoken(name), label: name, trade: text(c.trade, 50) || null, contact_name: text(c.contact_name, 80) || null });
  }
  return out;
}

// -> the company with this id, or null (an id that is not among the companies of the project)
export const findCompany = (companies, id) => (id && Array.isArray(companies) ? companies.find((c) => c && c.id === id) || null : null);

// The company an address of the list names: one of the companies of the project — or, when it is not among them (they did not arrive, or it is
// not one of them), the same id under the name "חברה": the page narrows its list by that id either way, so whatever is asked on top of that list
// must not widen it quietly. Only an id that looks like one is kept this way.   -> a company | null
export const companyOfAddress = (companies, id) => findCompany(companies, id)
  || (typeof id === 'string' && LOOKS_LIKE_ID.test(id) ? { id, name: UNNAMED, label: UNNAMED, trade: null, contact_name: null } : null);

// how a company is named in "מסונן לפי: …" and in what Viola says: as it is written in the app
export const companyLabel = (company) => (company && (company.label || company.name)) || null;
