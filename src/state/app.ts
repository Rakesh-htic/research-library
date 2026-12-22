// App-level state (Zustand): sign-in, the Library service, session-expired banner.
// Mode "e2e" (vite --mode e2e) swaps in fake auth + an in-memory Drive kept in localStorage.
import { create } from 'zustand';
import { DRIVE_NOT_GRANTED, DRIVE_NOT_GRANTED_TEXT, FakeAuth, GoogleAuth, lastEmail, type AuthProvider, type Profile } from '../auth/google';
import type { Registry } from '../core/schemas';
import { DriveAdapter } from '../storage/drive';
import { DexieStore } from '../storage/local';
import { MemoryAdapter } from '../storage/memory';
import { StorageError, type StorageAdapter } from '../storage/types';
import { Library } from './library';

export const FAKE_BACKEND = import.meta.env.MODE === 'e2e';
export const FAKE_DRIVE_KEY = 'rl-fake-drive';

type AuthStatus = 'booting' | 'signedOut' | 'signingIn' | 'signedIn';

type AppState = {
  auth: AuthStatus;
  profile: Profile | null;
  authError: string;
  sessionExpired: boolean;
  /** Started without internet (Google not reachable): working on this device's copy. */
  offline: boolean;
  library: Library | null;
  registry: Registry | null;
  libError: string;
  /** 2.6: this account allowed the full Drive permission (needed for shared databases). */
  fullDrive: boolean;
  /** Ask for it (call from a click). */
  requestFullDrive(): Promise<boolean>;
  boot(): Promise<void>;
  signIn(interactive: boolean): Promise<void>;
  reauth(): Promise<void>;
  signOut(): Promise<void>;
  reloadLibrary(): Promise<void>;
};

const auth: AuthProvider = FAKE_BACKEND ? new FakeAuth() : new GoogleAuth();
let adapter: StorageAdapter | null = null;
let booted = false;

export const useApp = create<AppState>((set, get) => {
  auth.onExpired(() => set({ sessionExpired: true }));
  // renewed on a click (e.g. opening a PDF after the laptop was locked): resume sync, push what waited
  auth.onRenewed(() => {
    if (!get().sessionExpired) return;
    set({ sessionExpired: false });
    void get().library?.flushAll();
  });

  async function startLibrary(profile: Profile) {
    if (FAKE_BACKEND) {
      const m = new MemoryAdapter(FAKE_DRIVE_KEY, auth);
      m.me = profile.email === 'test.user@example.com' ? '' : profile.email; // the e2e default user owns the old fake files
      adapter = m;
    } else adapter = new DriveAdapter(auth);
    adapter.setAllDrives(auth.hasFullDrive());
    set({ fullDrive: auth.hasFullDrive() });
    const library = new Library(adapter, new DexieStore(profile.email || 'default'));
    library.who = profile.email || null;
    library.subscribe(() => set({ registry: library.registry }));
    set({ library, registry: library.registry, libError: '' });
    exposeDevApi(library);
    try {
      await library.load();
    } catch (e) {
      // offline: the cached registry is already shown; not an error
      if (e instanceof StorageError && e.code === 'offline') return;
      set({ libError: e instanceof Error ? e.message : String(e) });
    }
  }

  return {
    auth: 'booting',
    profile: null,
    authError: '',
    sessionExpired: false,
    offline: false,
    library: null,
    registry: null,
    libError: '',
    fullDrive: false,

    async requestFullDrive() {
      const ok = await auth.requestFullDrive();
      adapter?.setAllDrives(ok);
      set({ fullDrive: ok });
      return ok;
    },

    async boot() {
      if (booted) return;
      booted = true;
      if (!lastEmail()) return set({ auth: 'signedOut' });
      try {
        await get().signIn(false);
      } catch (e) {
        // no internet: open this device's copy with the last account; sync resumes when back online
        const msg = e instanceof Error ? e.message : String(e);
        if (!navigator.onLine || /load Google sign-in|did not load|Failed to fetch|NetworkError/i.test(msg)) {
          const email = lastEmail();
          set({ auth: 'signedIn', profile: { email, name: email, picture: '' }, offline: true, authError: '' });
          await startLibrary({ email, name: email, picture: '' });
          const back = () => {
            window.removeEventListener('online', back);
            set({ offline: false });
            void (async () => {
              try {
                await auth.signIn(false);
                await get().library?.flushAll();
                await get().reloadLibrary();
              } catch {
                set({ sessionExpired: true }); // "Sign in again" — changes stay safe on this device
              }
            })();
          };
          window.addEventListener('online', back);
        }
      }
    },

    async signIn(interactive) {
      set({ auth: 'signingIn', authError: '' });
      try {
        const profile = await auth.signIn(interactive);
        set({ auth: 'signedIn', profile, sessionExpired: false });
        await startLibrary(profile);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const text =
          msg === DRIVE_NOT_GRANTED ? DRIVE_NOT_GRANTED_TEXT : msg === 'popup_blocked' ? 'The sign-in window was blocked. Allow pop-ups for this site.' : msg;
        set({ auth: 'signedOut', authError: interactive || msg === DRIVE_NOT_GRANTED ? text : '' });
        throw e;
      }
    },

    async reauth() {
      try {
        await auth.signIn(true);
        set({ sessionExpired: false });
        await get().library?.flushAll(); // push what waited while signed out
        await get().reloadLibrary();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        set({ libError: msg === DRIVE_NOT_GRANTED ? DRIVE_NOT_GRANTED_TEXT : msg });
      }
    },

    async signOut() {
      await get().library?.closeAll().catch(() => undefined);
      auth.signOut();
      adapter = null;
      set({ auth: 'signedOut', profile: null, library: null, registry: null, sessionExpired: false });
      location.hash = '#/';
    },

    async reloadLibrary() {
      const lib = get().library;
      if (!lib) return;
      try {
        set({ libError: '' });
        await lib.load();
      } catch (e) {
        set({ libError: e instanceof Error ? e.message : String(e) });
      }
    },
  };
});

/** window.RLAPI in dev / e2e builds: automation hooks (never in the production build). */
function exposeDevApi(library: Library) {
  if (!import.meta.env.DEV && !FAKE_BACKEND) return;
  const w = window as unknown as { RLAPI?: Record<string, unknown> };
  w.RLAPI = {
    ...(w.RLAPI ?? {}),
    library,
    auth,
    makeSamplePapers: (n: number) => import('../modules/sample/sample').then(m => m.makeSamplePapers(n)),
    setOffline(v: boolean) {
      if (adapter instanceof MemoryAdapter) adapter.offline = v;
    },
  };
}
