// "New version available → Reload" (the new service worker waits for this click) + a one-time "works offline" note.
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '../ui/ui';

export function UpdatePrompt() {
  const {
    needRefresh: [need, setNeed],
    offlineReady: [ready, setReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      // look for a new version every hour while the app is open
      if (r) setInterval(() => void r.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setReady(false), 6000);
    return () => clearTimeout(t);
  }, [ready, setReady]);
  if (need)
    return (
      <div className="toast" role="alert" data-testid="update-prompt">
        <span>New version available.</span>
        <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
          Reload
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setNeed(false)}>
          Later
        </Button>
      </div>
    );
  if (ready)
    return (
      <div className="toast" role="status">
        Ready to work offline.
      </div>
    );
  return null;
}
