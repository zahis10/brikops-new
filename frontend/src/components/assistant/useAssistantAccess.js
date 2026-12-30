import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { assistantAccessService } from '../../services/assistantAccessService';
import { cleanAccess, mayAskAsChosen, needsConsent } from '../../utils/assistantAccess';
import { keepsOf, mayKeep } from '../../utils/assistantKeeps';
import { REFRESH_MS, MIN_GAP_MS } from '../../utils/assistantSwitch';

// What the server said about this user and the assistant — one answer for the whole app: her doorway (AssistantHost.jsx) and her window
// (AssistantSheet.jsx) read the same one. It is read while it is needed, every few minutes and when the user comes back to the app, like her switch
// (useAssistantMode.js): taking a manager off the list reaches his open app within minutes. When the server cannot be reached the last answer stays;
// until there was one, nothing is open. `later` = he said "לא עכשיו" to the consent text: he is not asked again until the app is opened anew.
// `keeps` = the server said that his consent is to a text that says a sentence she failed on is kept (utils/assistantKeeps.js).
const kept = { userId: null, value: null, at: 0, later: false, busy: false, keeps: false };
const listeners = new Set();
const tell = () => { listeners.forEach((fn) => fn()); };
const keep = (userId, value, keeps) => {
  if (kept.userId !== userId) kept.later = false;
  kept.userId = userId; kept.value = value; kept.at = Date.now(); kept.keeps = keeps === true;
  tell();
};
const read = async (userId) => {
  if (kept.busy || (kept.userId === userId && Date.now() - kept.at < MIN_GAP_MS)) return;
  kept.busy = true;
  try {
    const said = await assistantAccessService.read();
    const value = cleanAccess(said);
    if (value) keep(userId, value, keepsOf(said));
  } catch (e) {
    // no reception, or a server that does not know the address yet: what was read before stays in force
  } finally {
    kept.busy = false;
  }
};

export function useAssistantAccess(active) {
  const { user } = useAuth();
  const userId = user ? user.id : null;
  const [, bump] = useState(0);

  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);

  useEffect(() => {
    if (!active || !userId) return undefined;
    const again = () => { if (!document.hidden) read(userId); };
    again();
    const timer = window.setInterval(again, REFRESH_MS);
    document.addEventListener('visibilitychange', again);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', again); };
  }, [active, userId]);

  const mine = !!active && !!userId && kept.userId === userId;
  return { access: mine ? kept.value : null, later: mine && kept.later, keeps: mine && kept.keeps };
}

// The consent of a chosen manager, for her window: whether its text is on the screen now, and what its buttons do.
export function useAssistantConsent() {
  const { user } = useAuth();
  const userId = user ? user.id : null;
  const { access, later, keeps } = useAssistantAccess(!!user && user.platform_role !== 'super_admin');
  const [review, setReview] = useState(false);   // opened by hand, from the line "פרטיות ו-AI" of her window
  const [busy, setBusy] = useState(false);
  const save = async (call, consent, failed) => {
    setBusy(true);
    try {
      const data = await call();
      if (!data || data.consent !== consent) throw new Error('not saved');
      keep(userId, { ...access, consent }, consent && keepsOf(data));   // the server says which text he agreed to
      if (!consent) kept.later = true;        // he took it back: her window opens, without the model
      setReview(false);
      tell();
    } catch (e) {
      toast.error(failed);
    } finally {
      setBusy(false);
    }
  };
  return {
    offered: !!access && access.model === true,              // the line "פרטיות ו-AI" is shown
    agreed: !!access && access.consent === true,
    keeps: mayKeep(access, keeps),                          // a sentence she failed on may be kept: the whole miss leaves the device (assistantMiss.forUser)
    ask: mayAskAsChosen(access),                            // his sentences may go to the model (through the chosen managers' address)
    open: review || needsConsent(access, later),            // the consent text is on the screen
    busy,
    yes: () => save(assistantAccessService.agree, true, 'ההסכמה לא נשמרה. נסה שוב.'),
    withdraw: () => save(assistantAccessService.withdraw, false, 'הביטול לא נשמר. נסה שוב.'),
    notNow: () => { kept.later = true; setReview(false); tell(); },
    show: () => setReview(true),
    back: () => setReview(false),
  };
}
