import { useEffect, useState } from 'react';
import { projectService } from '../services/api';
import { findPlace, placeLabel } from '../utils/taskPlace';

// The place the list of all the project's defects is narrowed to (#639): ?unit=<id> or ?building=<id> in the address of ProjectTasksPage.
//   -> { unitId, buildingId, label }   the id for the request to the server (an apartment wins over a building), and the name for "מסונן לפי: …"
// The structure of the project is asked for only when there is a place in the address (the same cached request the project page makes).
// Until it arrives — and for an id that is not in it — the name is just "דירה" / "בניין": the server filters by the id it was given either way,
// so the page always says that its list is narrowed (and "נקה" is there to undo it).
export default function useTaskPlace(projectId, searchParams) {
  const unitId = searchParams.get('unit') || '';
  const buildingId = unitId ? '' : (searchParams.get('building') || '');
  const [structure, setStructure] = useState(null);
  useEffect(() => {
    if (!projectId || !(unitId || buildingId)) return undefined;
    let alive = true;
    projectService.getHierarchy(projectId).then((data) => { if (alive) setStructure(data || null); }, () => {});
    return () => { alive = false; };
  }, [projectId, unitId, buildingId]);
  const { building, unit } = findPlace(structure, buildingId, unitId);
  return { unitId, buildingId, label: placeLabel(building, unit) || (unitId ? 'דירה' : buildingId ? 'בניין' : null) };
}
