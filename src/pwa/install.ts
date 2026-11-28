// "Install app": keep the browser's install prompt so a button can show it later.
import { create } from 'zustand';

type BIP = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallUi = { prompt: BIP | null; installed: boolean; install(): Promise<void> };

export const useInstall = create<InstallUi>((set, get) => ({
  prompt: null,
  installed: typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches,
  async install() {
    const p = get().prompt;
    if (!p) return;
    await p.prompt();
    const r = await p.userChoice;
    set({ prompt: null, installed: r.outcome === 'accepted' });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    useInstall.setState({ prompt: e as BIP });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ prompt: null, installed: true }));
}
