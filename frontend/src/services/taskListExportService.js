// #652 — the list of the defects, as it is filtered on the screen right now, as one file (Excel or PDF).
// What is sent is what the list page itself sends to GET /api/tasks for that list — the same fields, and no other — so the file holds exactly the
// defects of the list: all of them, not only the ones that were already loaded on the screen. The server asks its own list for them, with the same
// rules of who may see what, and builds the file as the export of a building does.
// Server: POST /api/defects/export-list { ...the fields of the list, format: 'excel' | 'pdf', label: the page's words for what is filtered } -> the file.
import axios from 'axios';
import { API, getAuthHeader } from './api';
import { downloadBlob } from '../utils/fileDownload';

const FIELDS = ['project_id', 'status', 'status_in', 'bucket_key', 'assignee_id', 'overdue', 'q', 'unit_id', 'building_id', 'company_id'];
const MIME = { excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' };

// the fields of the list that are sent: only the known ones, and only those that say something
export function listFields(params) {
  const out = {};
  for (const key of FIELDS) { const v = params ? params[key] : null; if (v !== null && v !== undefined && v !== '' && v !== false) out[key] = v; }
  return out;
}

export async function exportTaskList(params, format, label) {
  const kind = format === 'pdf' ? 'pdf' : 'excel';
  const body = { ...listFields(params), format: kind };
  if (typeof label === 'string' && label.trim()) body.label = label.trim().slice(0, 300);      // printed in the PDF as the line "סינון: …"
  const response = await axios.post(`${API}/defects/export-list`, body, { headers: getAuthHeader(), responseType: 'blob' });
  const named = /filename="?([^";]+)"?/.exec(response.headers['content-disposition'] || '');
  const name = named ? named[1] : `defects_list_${new Date().toISOString().slice(0, 10)}${kind === 'pdf' ? '.pdf' : '.xlsx'}`;
  return downloadBlob(new Blob([response.data], { type: MIME[kind] }), name, MIME[kind]);
}
