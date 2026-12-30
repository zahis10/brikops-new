// "ויולה: מה לא הלך" — a card of the admin page, under "הגדרות פלטפורמה": where Viola did not do well, so that she can be made better
// (utils/assistantMiss.js says what a "miss" is and what is kept of it). Three numbers of the last 30 days, of every user — no sentence, no name;
// and under them the sentences themselves, for now of the super admins only, each with what she did with it and when.
// The card only reads (services/assistantMissService.js): nothing here can be changed, and everything is deleted by the server after 30 days.
import React, { useEffect, useState } from 'react';
import { Loader2, MessageCircleWarning } from 'lucide-react';
import { assistantMissService } from '../../services/assistantMissService';
import { KINDS, MISS_WORDS, cleanMisses, whenOf } from '../../utils/assistantMiss';

// a state colour is only ever a tag: red = a person said it was wrong; amber = the model did not answer; slate = nobody understood
const TAG = { wrong: 'bg-red-50 text-red-700', silent: 'bg-amber-50 text-amber-800', cannot: 'bg-slate-100 text-slate-700' };

export default function AssistantMissesCard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    assistantMissService.list()
      .then((next) => { if (alive) { const clean = cleanMisses(next); if (clean) setData(clean); else setError(MISS_WORDS.failed); } })
      .catch(() => { if (alive) setError(MISS_WORDS.failed); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const now = new Date();
  return (
    <div className="bg-white rounded-xl border shadow-sm p-4" dir="rtl">
      <div className="flex items-center gap-2 mb-1">
        <MessageCircleWarning className="w-4 h-4 text-slate-500" aria-hidden="true" />
        <h3 className="text-sm font-bold text-slate-700">{MISS_WORDS.title}</h3>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">{MISS_WORDS.about}</p>
      {loading ? <Loader2 className="w-5 h-5 mt-3 animate-spin text-slate-500" aria-label="טוען" /> : error ? (
        <div className="text-xs text-red-600 mt-3" role="alert">{error}</div>
      ) : (
        <>
          <div className="mt-4 text-xs font-medium text-slate-500">{MISS_WORDS.days(data.days)}</div>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {KINDS.map((kind) => (
              <div key={kind} className="rounded-lg border border-slate-200 px-2 py-2.5 text-center">
                <dd className="text-xl font-bold leading-none text-slate-900">{data.counts[kind]}</dd>
                <dt className="mt-1.5 text-xs text-slate-600">{MISS_WORDS.kinds[kind]}</dt>
              </div>
            ))}
          </dl>
          <div className="mt-5 text-sm font-medium text-slate-800">{MISS_WORDS.list}</div>
          {data.items.length === 0 ? <div className="mt-1 text-xs text-slate-500">{MISS_WORDS.none}</div> : (
            <ul className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {data.items.map((m, i) => (
                <li key={m.id || i} className="px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${TAG[m.kind]}`}>{MISS_WORDS.kinds[m.kind]}</span>
                    <span className="text-xs text-slate-500">{whenOf(m.at, now)}</span>
                  </div>
                  <div className="mt-2 text-sm font-bold leading-snug text-slate-900">"{m.text}"</div>
                  {m.did && <div className="mt-1 text-xs leading-relaxed text-slate-600">{m.did}</div>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
