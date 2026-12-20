import React, { Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAssistantMode } from './useAssistantMode';
import { useAssistantAccess } from './useAssistantAccess';
import { canSee, greeting, isQuiet, projectIdOf } from '../../utils/assistantSwitch';
import { asksAccess } from '../../utils/assistantAccess';

// The assistant's doorway — the only part of her that every user's app loads. It decides whether Viola is shown at all:
// the switch of the admin page allows it for this user, and a project screen is open (but not a screen of filling in or signing).
// Everything else — her button, her picture, her window — is loaded only then.
// She is an extra: if her code cannot be loaded, or fails while it runs, she is simply not there — the page itself is never affected.
const AssistantButton = React.lazy(() => import('./AssistantButton').catch(() => ({ default: () => null })));

class Quiet extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* nothing to report: she steps aside */ }
  render() { return this.state.failed ? null : this.props.children; }
}

const AssistantHost = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const projectId = projectIdOf(pathname);
  const mode = useAssistantMode(!!user && !!projectId);
  // on "chosen" (and on "all") a regular user's app asks the server about its own user: is he one of the managers the super admin chose
  const { access } = useAssistantAccess(!!projectId && asksAccess(mode, user));

  // leaving the project's screens: the next entry is greeted again
  useEffect(() => { if (!projectId) greeting.project = null; }, [projectId]);

  if (!projectId || isQuiet(pathname) || !canSee(mode, user, access)) return null;
  return (
    <Quiet>
      <Suspense fallback={null}>
        <AssistantButton projectId={projectId} />
      </Suspense>
    </Quiet>
  );
};

export default AssistantHost;
