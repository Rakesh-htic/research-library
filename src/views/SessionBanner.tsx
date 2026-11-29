import { useApp } from '../state/app';
import { Button } from '../ui/ui';
import { useSyncExternalStore } from 'react';

const sub = (f: () => void) => {
  window.addEventListener('online', f);
  window.addEventListener('offline', f);
  return () => {
    window.removeEventListener('online', f);
    window.removeEventListener('offline', f);
  };
};
export const useOnline = () => useSyncExternalStore(sub, () => navigator.onLine);

/** Non-blocking: unsaved changes stay in IndexedDB until you resume sync (one click). */
export function SessionBanner() {
  const expired = useApp(s => s.sessionExpired);
  const reauth = useApp(s => s.reauth);
  const libError = useApp(s => s.libError);
  const online = useOnline();
  const reload = useApp(s => s.reloadLibrary);
  return (
    <>
      {!online && (
        <div className="banner banner-info" role="status" data-testid="offline-banner">
          <span>Offline. You can keep working; changes are saved on this device and sync when you're back online.</span>
        </div>
      )}
      {expired && (
        <div className="banner banner-info" role="status" data-testid="sync-paused">
          <span>Sync paused (Google sign-in lasts 1 hour). Your changes are kept on this device.</span>
          <Button size="sm" variant="secondary" onClick={() => void reauth()}>
            Resume sync
          </Button>
        </div>
      )}
      {libError && (
        <div className="banner banner-danger" role="alert">
          <span>{libError}</span>
          <Button size="sm" variant="secondary" onClick={() => void reload()}>
            Retry
          </Button>
        </div>
      )}
    </>
  );
}
