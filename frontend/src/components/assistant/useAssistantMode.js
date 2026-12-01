import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { configService } from '../../services/api';
import { cleanMode, REFRESH_MS, MIN_GAP_MS } from '../../utils/assistantSwitch';

// The assistant's switch (off / admin / all) as the server holds it now.
// It starts from what the app already read when the user signed in, and while `active` (a project screen is open) it is read again:
// every few minutes, and whenever the user comes back to the app. So switching her off on the admin page reaches open apps within
// minutes, with no deploy. Until the switch was read once she is hidden. When the server cannot be reached the last value simply
// stays (she must not vanish because of bad reception); the next read that succeeds decides.
export function useAssistantMode(active) {
  const { features } = useAuth();
  const [mode, setMode] = useState('off');
  const lastRead = useRef(0);

  useEffect(() => {
    if (!features || !('assistant_mode' in features) || lastRead.current) return;
    lastRead.current = Date.now();
    setMode(cleanMode(features.assistant_mode));
  }, [features]);

  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    let busy = false;
    const read = async () => {
      if (busy || document.hidden || Date.now() - lastRead.current < MIN_GAP_MS) return;
      busy = true;
      try {
        const data = await configService.getFeatures();
        if (alive) { lastRead.current = Date.now(); setMode(cleanMode(data && data.feature_flags && data.feature_flags.assistant_mode)); }
      } catch (e) {
        // no reception: the last value that was read stays in force
      } finally {
        busy = false;
      }
    };
    read();
    const timer = window.setInterval(read, REFRESH_MS);
    document.addEventListener('visibilitychange', read);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', read); };
  }, [active]);

  return mode;
}
