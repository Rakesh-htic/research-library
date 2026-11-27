import { useApp } from '../state/app';
import { Button } from '../ui/ui';

/** Non-blocking: unsaved changes stay in IndexedDB until you sign in again. */
export function SessionBanner() {
  const expired = useApp(s => s.sessionExpired);
  const reauth = useApp(s => s.reauth);
  const libError = useApp(s => s.libError);
  const reload = useApp(s => s.reloadLibrary);
  return (
    <>
      {expired && (
        <div className="banner banner-warn" role="alert">
          <span>Sign in again to keep saving to Google Drive. Your changes are safe on this device.</span>
          <Button size="sm" variant="secondary" onClick={() => void reauth()}>
            Sign in again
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
