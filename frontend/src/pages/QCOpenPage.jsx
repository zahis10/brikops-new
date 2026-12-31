import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { qcService } from '../services/api';

// One address for "the stage S of this apartment" / "the stage S of this floor" in execution control:
//   /projects/<project>/qc/open?stage=<stage id>&unit=<unit id>      or      …&floor=<floor id>
// The screen of a stage lives under the run of its floor or of its apartment, and a run has an id only the server knows. This page asks for the run
// exactly as the app does when a floor or an apartment is tapped (qcService.getFloorRun / getUnitRun), and puts the screen of the stage in its own place
// in the history — so "back" does not return here. Viola opens it (utils/assistantQc.js); it marks nothing and changes nothing.
// A stage the run does not have (the project's stages were changed): the page of the floor, where every stage is listed.
export default function QCOpenPage() {
  const { projectId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const stage = params.get('stage') || '', unit = params.get('unit') || '', floor = params.get('floor') || '';

  useEffect(() => {
    let live = true;
    const open = async () => {
      try {
        if (!stage || (!unit && !floor)) throw new Error('nothing to open');
        const data = unit ? await qcService.getUnitRun(unit) : await qcService.getFloorRun(floor);
        if (!live) return;
        const run = data && data.run, floorId = run && (run.floor_id || floor);
        if (!run || !run.id || !floorId) throw new Error('no run');
        const base = `/projects/${projectId}`;
        if (!(data.stages || []).some((s) => s && s.id === stage)) { navigate(`${base}/floors/${floorId}`, { replace: true }); return; }
        const url = `${base}/qc/floors/${floorId}/run/${run.id}/stage/${stage}`;
        if (!unit) { navigate(url, { replace: true }); return; }
        const name = String(data.unit_name || '');
        const back = run.building_id ? `${base}/buildings/${run.building_id}/floors/${floorId}/qc/units?stage_id=${encodeURIComponent(stage)}` : `${base}/floors/${floorId}`;
        const query = new URLSearchParams({ unitId: unit, unitName: name, returnTo: back });
        navigate(`${url}?${query.toString()}`, { replace: true, state: { returnTo: back, unitName: name, unitId: unit, scope: 'unit' } });
      } catch (err) {
        if (live) setFailed(true);
      }
    };
    open();
    return () => { live = false; };
  }, [projectId, stage, unit, floor, navigate]);

  if (!failed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center" dir="rtl">
      <p className="text-base text-slate-700">לא הצלחתי לפתוח את השלב הזה בבקרת הביצוע.</p>
      <button type="button" onClick={() => navigate(`/projects/${projectId}/qc`, { replace: true })} className="min-h-[44px] rounded-lg bg-amber-500 px-5 text-sm font-bold text-white">
        לבקרת הביצוע של הפרויקט
      </button>
    </div>
  );
}
