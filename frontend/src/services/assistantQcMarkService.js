// "תקין" / "לא תקין" through Viola (utils/assistantQcMark.js): the two things her window asks the server for.
//   markEnd(request, end)                 -> her answer to a sentence that says a mark: when the place and the stage are clear, the items of that stage are read
//                                            (GET /api/qc/units/<id>/run or /api/qc/floors/<id>/run — the addresses the stage screen itself reads) and the
//                                            card is prepared. Nothing is marked here.
//   markItems(runId, ids, status, note)   -> after the person pressed the approval: PATCH /api/qc/run/<run>/item/<item> { status } (and { note } with
//                                            "לא תקין") for each item, one after the other — the address the two buttons of the stage screen use.
// Nothing new on the server. A failure to read is "no items": she says so and offers the screen; a mark that was refused is counted and said.
import axios from 'axios';
import { API, getAuthHeader } from './api';
import { markAnswer, stageOf, withoutMark } from '../utils/assistantQcMark';

const WAIT_MS = 8000;

export async function readRun(at) {
  try {
    const url = at.unit ? `${API}/qc/units/${encodeURIComponent(at.unit)}/run` : `${API}/qc/floors/${encodeURIComponent(at.floor)}/run`;
    const response = await axios.get(url, { headers: getAuthHeader(), timeout: WAIT_MS });
    return response.data;
  } catch (err) {
    return null;
  }
}

export async function markEnd(request, end) {
  const at = stageOf(end);
  if (!at) return withoutMark(end);
  return markAnswer(request, end, at, await readRun(at));
}

export async function markItems(runId, ids, status, note) {
  let done = 0, failed = 0;
  for (const id of ids) {
    try {
      await axios.patch(`${API}/qc/run/${encodeURIComponent(runId)}/item/${encodeURIComponent(id)}`, status === 'fail' ? { status, note } : { status }, { headers: getAuthHeader(), timeout: WAIT_MS });
      done += 1;
    } catch (err) {
      failed += 1;
    }
  }
  return { done, failed };
}
