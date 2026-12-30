// What the AI model understood of a LIST or of a PAGE goes in as it is — the second step of the direction Zahi set on 30.12: "ברגע שהיא מתוכנתת בצורה מסוימת ולא
// משתמשת בAI לצערי זה מתכון לכישלון טוטאלי כי יש אינסוף אפשרויות שאנחנו לא יכולים לכסות הכל". (The first step, for a new defect: assistantDefectReading.js.)
// Until now every such reading was said to her own rules as one sentence in her words ("הליקויים הפתוחים של אלומיניום בבניין 2"), and they read it back
// (assistantReading.js). In a project that has a company named exactly as she says a trade ("אלומיניום", "ריצוף", "אינסטלטור") her rules took the word for
// the name of that company, and the list came narrowed to one company instead of to the trade the model had understood.
// Here the keys of a reading — a status, a trade, "late", the word to look for, the key of a page — are put straight into the address of the list or of the
// page (assistantHere.listAddress and assistantParser.pageAddress: the two functions her own rules end in), and a building the reading names by its place in
// the list her window sent is taken as it is. Her rules are still asked for whatever has to be FOUND in the project by a name or a number that can be said in
// several ways: a company or a person, a floor, a building that is not of the list, an apartment that several buildings have (her question which building
// stays hers), and words the model could not place. For those this file gives nothing, and the reading goes the way it went before.
// The model still decides nothing by itself: a key is of a closed list, the place is the project's own, and the address is one her rules could have built.
// Pure functions — no React, no network, no storage.
import { listAddress, hereFilter, merge, NO_FILTER, SEARCHABLE } from './assistantHere';
import { pageAddress } from './assistantParser';
import { unitsOf } from './taskPlace';

// `r` = a reading that went through assistantReading.tidyReading; `here` = { pathname, search } of the page that is open (a reading that goes on from the
// list on the screen — "more" — is put on top of what that list shows).
//   -> her "go" answer { kind: 'go', url, where, note? }   |   null: a part of the reading is hers to find, or it gives nothing to go by here
export function directOf(r, structure, projectId, here) {
  if (!r || r.who || r.floor || r.rest) return null;   // a name, a floor, words that were not placed: her rules look them up, and ask what has to be asked
  const all = structure && Array.isArray(structure.buildings) ? structure.buildings : [];
  if (r.buildings.length > 1 || (r.building && !r.buildings.length)) return null;   // several buildings: the choice is hers to offer; a building that is not of the list: hers to find
  const named = r.buildings.length ? all[r.buildings[0]] : null;
  if (r.buildings.length && !(named && named.id != null)) return null;
  let building = named, unit = null;
  if (r.unit) {   // the apartment, by its number: in the building that was named, or the only such apartment of the project
    const found = (named ? [named] : all).flatMap((b) => unitsOf(b).filter((u) => String(u.unit_no) === r.unit).map((u) => ({ b, u })));
    if (found.length !== 1) return null;   // no such apartment (she says so, in her words), or several buildings have it (her question which building)
    building = found[0].b; unit = found[0].u;
  }
  const filtered = !!(r.status || r.trade || r.late || r.word);
  if (r.do === 'page') {   // a page of a place. A page with no place goes by its key already (assistantModel.byModel)
    if (filtered || r.more || !(building || unit)) return null;
    const a = pageAddress({ intent: r.page ? 'page' : unit ? 'unit' : 'building', page: r.page, building, unit, questions: [] }, projectId);
    return a ? { kind: 'go', ...a } : null;
  }
  // a list. A place alone is a page of that place — its own page of defects, hers to choose — and not a filtered list
  if (!filtered || (r.word && !SEARCHABLE.test(r.word))) return null;
  const a = listAddress(merge((r.more && hereFilter(here, structure, projectId)) || NO_FILTER, { status: r.status, bucket: r.trade, late: r.late, q: r.word, building, unit }), projectId);
  return { kind: 'go', url: a.url, where: a.where };
}
