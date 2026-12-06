import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { SOON, SLOW, waiting } from '../../utils/assistantArrival';

// Viola goes to a page, and says "פתחתי את …" when that page is really on the screen (#641).
// The address changes at once, but the app keeps the page that was open until the code of the next one has arrived; `key` of useLocation()
// changes only then. So she waits for it — and what she says in the meantime is assistantArrival.js: nothing for a moment, then "פותחת את …",
// and after a long wait that the connection is slow. The toast of the arrival (its title, and its options: the note, "ביטול" / "לא נכון")
// is the one AssistantSheet has always built.
//   -> go(url, where, title, options)
let count = 0;
export default function useArrival() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const shown = useRef(key); shown.current = key;   // the page that is on the screen now
  const wait = useRef(null);                         // the page she is waiting for: { from, id, title, options, said, timers }
  const stop = useCallback((arrived) => {
    const w = wait.current; if (!w) return;
    wait.current = null; w.timers.forEach(clearTimeout);
    if (arrived) toast.success(w.title, w.said ? { description: undefined, ...w.options, id: w.id } : w.options);
    else if (w.said) toast.dismiss(w.id);
  }, []);
  useEffect(() => { if (wait.current && key !== wait.current.from) stop(true); }, [key, stop]);
  // she left the screen before the page came (it is not a page of the project, or it failed): she says nothing more
  useEffect(() => () => stop(false), [stop]);
  return useCallback((url, where, title, options) => {
    stop(false);   // a page she was asked for before, and that has not come
    const w = { from: shown.current, id: `viola-arrival-${(count += 1)}`, title, options, said: false, timers: [] };
    const say = (ms) => { const t = wait.current === w ? waiting(where, ms) : null; if (!t) return; w.said = true; toast.loading(t.title, { id: w.id, description: t.description }); };
    w.timers = [setTimeout(() => say(SOON), SOON), setTimeout(() => say(SLOW), SLOW)];
    wait.current = w;
    navigate(url);
  }, [navigate, stop]);
}
