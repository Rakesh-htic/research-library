// Google Identity Services, token model. The access token lives in memory only.
// A token lasts 1 hour. The token model can only renew through a (briefly flashing) Google window,
// so it renews only right after a user click or key press (e.g. opening a PDF after the laptop was
// locked): the window flashes once and the action goes on. Without a click (background sync) it
// pauses quietly ("Sync paused · Resume") and edits wait in IndexedDB.
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES } from '../config';
import type { TokenSource } from '../storage/drive';

export type Profile = { email: string; name: string; picture: string };

export interface AuthProvider extends TokenSource {
  readonly kind: 'google' | 'fake';
  /** Called after a token was renewed (on a click): sync can resume. */
  onRenewed(fn: () => void): void;
  /** interactive=false: try without UI (may fail when the browser blocks the popup). */
  signIn(interactive: boolean): Promise<Profile>;
  signOut(): void;
  onExpired(fn: () => void): void;
  /** 2.6 sharing: the full Drive permission (see other people's files in shared databases). */
  hasFullDrive(): boolean;
  /** Ask for it (must run right after a click). True = granted. */
  requestFullDrive(): Promise<boolean>;
}

type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string };
type TokenClient = { requestAccessToken(o?: { prompt?: string; login_hint?: string; scope?: string }): void };
type GoogleNs = {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string; message?: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
      hasGrantedAllScopes(r: TokenResponse, first: string, ...rest: string[]): boolean;
    };
  };
};
declare global {
  interface Window {
    google?: GoogleNs;
  }
}

const LAST_EMAIL = 'rl-last-email';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
/** Full Drive (2.6): asked only when someone uses sharing. */
export const FULL_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const FULL_KEY = (email: string) => 'rl-full-drive:' + email.toLowerCase();
const readFlag = (k: string) => {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
};
const writeFlag = (k: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(k, '1');
    else localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
};
/** Thrown when the user signed in but left the Google Drive checkbox unticked. */
export const DRIVE_NOT_GRANTED = 'drive_not_granted';
export const DRIVE_NOT_GRANTED_TEXT = 'Google Drive access was not allowed. Sign in again and tick “See, edit, create and delete only the specific Google Drive files you use with this app”.';
export const lastEmail = (): string => {
  try {
    return localStorage.getItem(LAST_EMAIL) ?? '';
  } catch {
    return '';
  }
};

// "The user just clicked or typed": the browser allows the Google window then (transient activation).
let lastGesture = 0;
if (typeof window !== 'undefined')
  for (const ev of ['pointerdown', 'keydown'])
    window.addEventListener(
      ev,
      () => {
        lastGesture = Date.now();
      },
      { capture: true, passive: true },
    );
export function userActive(now = Date.now()): boolean {
  const ua = (typeof navigator !== 'undefined' ? (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation : undefined);
  return ua ? ua.isActive : now - lastGesture < 4000;
}

let gsiLoad: Promise<void> | null = null;
function loadGsi(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoad) return gsiLoad;
  gsiLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gsiLoad = null;
      reject(new Error('Could not load Google sign-in. Check your connection.'));
    };
    document.head.appendChild(s);
  });
  return gsiLoad;
}

export class GoogleAuth implements AuthProvider {
  readonly kind = 'google';
  private accessToken: string | null = null;
  private expiresAt = 0;
  private profile: Profile | null = null;
  private client: TokenClient | null = null;
  private pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;
  private expiredFns: (() => void)[] = [];
  private renewedFns: (() => void)[] = [];
  private renewing: Promise<string | null> | null = null;
  /** True after a token came back without drive.file: ask with prompt 'consent' next time. */
  driveMissing = false;
  /** Ask for the full Drive scope with every token (this account turned sharing on). */
  private wantFull = readFlag(FULL_KEY(lastEmail()));
  /** The last token included the full Drive scope. */
  private full = false;

  private async ensureClient(): Promise<TokenClient> {
    if (this.client) return this.client;
    if (!GOOGLE_CLIENT_ID) throw new Error('No Google Client ID configured (see docs/GOOGLE_SETUP.md).');
    await loadGsi();
    const g = window.google;
    if (!g) throw new Error('Google sign-in did not load.');
    this.client = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPES,
      callback: r => {
        const p = this.pending;
        this.pending = null;
        if (!p) return;
        if (r.error || !r.access_token) return p.reject(new Error(r.error_description || r.error || 'Sign-in failed'));
        if (!g.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) {
          // granular consent: the Drive checkbox was left unticked. Next request shows the consent screen again.
          this.driveMissing = true;
          return p.reject(new Error(DRIVE_NOT_GRANTED));
        }
        this.driveMissing = false;
        this.full = g.accounts.oauth2.hasGrantedAllScopes(r, FULL_DRIVE_SCOPE);
        this.accessToken = r.access_token;
        this.expiresAt = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        p.resolve(r.access_token);
      },
      error_callback: e => {
        const p = this.pending;
        this.pending = null;
        p?.reject(new Error(e.type === 'popup_closed' ? 'Sign-in window was closed' : e.type === 'popup_failed_to_open' ? 'popup_blocked' : e.message || e.type));
      },
    });
    return this.client;
  }

  private async requestToken(prompt: string, timeoutMs: number): Promise<string> {
    const client = await this.ensureClient();
    if (this.pending) this.pending.reject(new Error('superseded'));
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending?.resolve === res) this.pending = null;
        reject(new Error('Sign-in timed out'));
      }, timeoutMs);
      const res = (t: string) => {
        clearTimeout(timer);
        resolve(t);
      };
      this.pending = {
        resolve: res,
        reject: e => {
          clearTimeout(timer);
          reject(e);
        },
      };
      const hint = this.profile?.email || lastEmail();
      client.requestAccessToken({ prompt, ...(hint ? { login_hint: hint } : {}), ...(this.wantFull ? { scope: GOOGLE_SCOPES + ' ' + FULL_DRIVE_SCOPE } : {}) });
    });
  }

  async signIn(interactive: boolean): Promise<Profile> {
    // interactive: user clicked; let them pick an account / consent. Silent: no prompt, short timeout.
    const prompt = this.driveMissing ? 'consent' : interactive ? (lastEmail() ? '' : 'select_account') : '';
    try {
      await this.requestToken(prompt, interactive ? 5 * 60000 : 15000);
    } catch (e) {
      // the full Drive permission was refused (e.g. no longer a tester): sign in without it
      if (!this.wantFull || (e instanceof Error && /closed|timed out|popup_blocked|superseded|drive_not_granted/i.test(e.message))) throw e;
      this.wantFull = false;
      await this.requestToken(prompt, interactive ? 5 * 60000 : 15000);
    }
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${this.accessToken}` } });
    if (!res.ok) throw new Error('Could not read your Google profile');
    const u = (await res.json()) as { email?: string; name?: string; picture?: string };
    this.profile = { email: u.email ?? '', name: u.name ?? u.email ?? '', picture: u.picture ?? '' };
    if (this.wantFull && !this.full) this.wantFull = false; // permission removed in the Google account
    if (!this.wantFull && readFlag(FULL_KEY(this.profile.email)) && this.full) this.wantFull = true;
    try {
      localStorage.setItem(LAST_EMAIL, this.profile.email);
    } catch {
      /* private mode */
    }
    return this.profile;
  }

  async token(): Promise<string> {
    if (this.accessToken && Date.now() < this.expiresAt - 60000) return this.accessToken;
    const t = await this.refresh();
    if (!t) throw Object.assign(new Error('Sync paused: click Resume sync, then try again'), { code: 'auth' });
    return t;
  }

  /** Renew: right after a click / key press the Google window may flash once; otherwise (background) pause quietly. */
  refresh(): Promise<string | null> {
    if (this.renewing) return this.renewing;
    if (!userActive() || this.driveMissing) {
      this.accessToken = null;
      this.expiredFns.forEach(f => f());
      return Promise.resolve(null);
    }
    this.renewing = this.requestToken('', 60000)
      .then(t => {
        this.renewedFns.forEach(f => f());
        return t as string | null;
      })
      .catch(() => {
        this.accessToken = null;
        this.expiredFns.forEach(f => f());
        return null;
      })
      .finally(() => {
        this.renewing = null;
      });
    return this.renewing;
  }
  onRenewed(fn: () => void) {
    this.renewedFns.push(fn);
  }

  scopeMissing() {
    this.driveMissing = true;
    this.expiredFns.forEach(f => f());
  }

  hasFullDrive() {
    return this.full;
  }
  async requestFullDrive(): Promise<boolean> {
    this.wantFull = true;
    try {
      await this.requestToken('', 5 * 60000);
    } catch (e) {
      this.wantFull = false;
      throw e;
    }
    if (!this.full) this.wantFull = false;
    if (this.profile) writeFlag(FULL_KEY(this.profile.email), this.full);
    return this.full;
  }

  signOut() {
    this.accessToken = null;
    this.expiresAt = 0;
    this.profile = null;
    try {
      localStorage.removeItem(LAST_EMAIL);
    } catch {
      /* ignore */
    }
  }
  onExpired(fn: () => void) {
    this.expiredFns.push(fn);
  }
}

/** Fake sign-in for tests and the e2e build: no network. */
export class FakeAuth implements AuthProvider {
  readonly kind = 'fake';
  private signedIn = false;
  private expiredFns: (() => void)[] = [];
  /** e2e can flip this to simulate an expired session. */
  expired = false;
  /** e2e: localStorage 'rl-fake-account' picks another (fake) person. */
  private email() {
    try {
      return localStorage.getItem('rl-fake-account') || 'test.user@example.com';
    } catch {
      return 'test.user@example.com';
    }
  }
  async signIn(interactive: boolean): Promise<Profile> {
    if (!interactive && !lastEmail()) throw new Error('not signed in before');
    this.signedIn = true;
    this.expired = false;
    const email = this.email();
    try {
      localStorage.setItem(LAST_EMAIL, email);
    } catch {
      /* ignore */
    }
    return { email, name: email === 'test.user@example.com' ? 'Test User' : email.split('@')[0]!, picture: '' };
  }
  hasFullDrive() {
    return readFlag('rl-fake-full:' + this.email());
  }
  async requestFullDrive() {
    writeFlag('rl-fake-full:' + this.email(), true);
    return true;
  }
  async token() {
    if (this.signedIn && this.expired && (await this.refresh())) return 'fake-token';
    if (!this.signedIn || this.expired) throw Object.assign(new Error('Sync paused: click Resume sync, then try again'), { code: 'auth' });
    return 'fake-token';
  }
  /** e2e: true = like Google, a click renews an expired session. */
  renewOnClick = true;
  private renewedFns: (() => void)[] = [];
  async refresh() {
    if (this.expired && this.renewOnClick && userActive()) {
      this.expired = false;
      this.renewedFns.forEach(f => f());
      return 'fake-token';
    }
    if (this.expired) {
      this.expiredFns.forEach(f => f());
      return null;
    }
    return 'fake-token';
  }
  onRenewed(fn: () => void) {
    this.renewedFns.push(fn);
  }
  signOut() {
    this.signedIn = false;
    try {
      localStorage.removeItem(LAST_EMAIL);
    } catch {
      /* ignore */
    }
  }
  onExpired(fn: () => void) {
    this.expiredFns.push(fn);
  }
}
