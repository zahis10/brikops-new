// A place in the list of all the project's defects (#639). That list (ProjectTasksPage, /projects/<id>/tasks) can be narrowed to one building
// or to one apartment: ?building=<id> or ?unit=<id> in its address. The id goes to the server as it is — the server decides what the user
// may see — and the name that is shown comes from the structure of the project (GET /projects/<id>/hierarchy).
// Pure functions, shared by the page (hooks/useTaskPlace.js) and by Viola (assistantHere.js), so that both name a place with the same words.
export const unitsOf = (building) => (building && Array.isArray(building.floors) ? building.floors : []).flatMap((f) => f.units || []);

// -> { building, unit } for the two ids. An apartment decides its building; an id that is not in the structure gives nulls.
export function findPlace(structure, buildingId, unitId) {
  const buildings = structure && Array.isArray(structure.buildings) ? structure.buildings : [];
  if (unitId) {
    for (const b of buildings) { const u = unitsOf(b).find((x) => x.id === unitId); if (u) return { building: b, unit: u }; }
    return { building: null, unit: null };
  }
  const b = buildingId ? buildings.find((x) => x.id === buildingId) : null;
  return { building: b || null, unit: null };
}

// a building that is called by a number alone ("10", "3א") is said with the word: "בניין 10" — "מסונן לפי: אינסטלטור · 10" says too little (#648)
const buildingName = (building) => { const name = String(building.name == null ? '' : building.name).trim(); return /^\d+[א-תA-Za-z]?$/.test(name) ? `בניין ${name}` : building.name; };
// how a place is named in "מסונן לפי: …" — the apartment first, as everywhere else in the app ("דירה 2, בניין 1")
export const placeLabel = (building, unit) => (building && unit ? `דירה ${unit.unit_no}, ${buildingName(building)}` : building ? buildingName(building) : null);
