import { useEffect } from 'react';
import './App.css';
import { useApp } from './state/app';
import { useRoute } from './router';
import { TipProvider } from './ui/ui';
import { Landing } from './views/Landing';
import { Home } from './views/Home';
import { AppSettings } from './views/AppSettings';
import { DatabaseShell } from './views/DatabaseShell';
import { SessionBanner } from './views/SessionBanner';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { Palette } from './palette/Palette';

export function App() {
  const auth = useApp(s => s.auth);
  const boot = useApp(s => s.boot);
  const route = useRoute();

  useEffect(() => {
    void boot();
  }, [boot]);

  if (auth === 'booting')
    return (
      <div className="splash" role="status">
        Signing in…
      </div>
    );
  if (auth !== 'signedIn')
    return (
      <>
        <Landing />
        <UpdatePrompt />
      </>
    );
  return (
    <TipProvider>
      <UpdatePrompt />
      <Palette />
      <div className="app">
        <SessionBanner />
        {route.name === 'db' ? <DatabaseShell key={route.id} id={route.id} view={route.view} {...(route.arg ? { arg: route.arg } : {})} /> : route.name === 'settings' ? <AppSettings /> : <Home />}
      </div>
    </TipProvider>
  );
}
