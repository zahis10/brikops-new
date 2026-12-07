import { useEffect, useState } from 'react';
import { projectCompanyService } from '../services/api';
import { companiesOf, findCompany, companyLabel, UNNAMED } from '../utils/taskCompany';

// The company the list of all the project's defects is narrowed to (#646): ?company=<id> in the address of ProjectTasksPage.
//   -> { companyId, label }   the id for the request to the server, and the name for "מסונן לפי: …"
// The companies of the project are asked for only when there is a company in the address (the same cached request the new-defect window makes).
// Until they arrive — and for an id that is not among them — the name is just "חברה": the server filters by the id it was given either way,
// so the page always says that its list is narrowed (and "נקה" is there to undo it).
export default function useTaskCompany(projectId, searchParams) {
  const companyId = searchParams.get('company') || '';
  const [companies, setCompanies] = useState(null);
  useEffect(() => {
    if (!projectId || !companyId) return undefined;
    let alive = true;
    projectCompanyService.list(projectId).then((data) => { if (alive) setCompanies(companiesOf(data)); }, () => {});
    return () => { alive = false; };
  }, [projectId, companyId]);
  return { companyId, label: companyId ? companyLabel(findCompany(companies, companyId)) || UNNAMED : null };
}
