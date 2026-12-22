// The top bar on every screen (2.9): logo → Home · breadcrumb · page tools · app settings · account.
import { Fragment, type ReactNode } from 'react';
import { useApp } from '../state/app';
import { useInstall } from '../pwa/install';
import { Logo } from '../ui/Logo';
import { Ico, Settings } from '../ui/icons';
import { Menu, Tip } from '../ui/ui';
import { navigate } from '../router';
import './appbar.css';

/** A breadcrumb step: a link, plain text (the current page, last) or a custom node (e.g. the project switcher). */
export type Crumb = { label: string; href?: string; node?: ReactNode };

export function AppBar({ crumbs = [], lead, children, right }: { crumbs?: Crumb[]; lead?: ReactNode; children?: ReactNode; right?: ReactNode }) {
  return (
    <header className="appbar">
      {lead}
      <a className="appbar-logo" href="#/" aria-label="Home: all databases" title="Home: all databases">
        <Logo size={28} />
        <span className="appbar-name">Research Library</span>
      </a>
      {crumbs.length > 0 && (
        <nav className="crumbs" aria-label="Breadcrumb">
          <ol>
            {crumbs.map((c, i) => (
              <Fragment key={i}>
                <li className="crumb-sep" aria-hidden="true">
                  ›
                </li>
                <li className="crumb">
                  {c.node ??
                    (c.href && i < crumbs.length - 1 ? (
                      <a href={c.href}>{c.label}</a>
                    ) : (
                      <span aria-current="page" title={c.label}>
                        {c.label}
                      </span>
                    ))}
                </li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}
      <div className="appbar-mid">{children}</div>
      <div className="appbar-right">
        {right}
        <Tip text="App settings">
          <a className="appbar-ico" href="#/settings" aria-label="App settings">
            <Ico icon={Settings} size={18} />
          </a>
        </Tip>
        <AccountMenu />
      </div>
    </header>
  );
}

export function AccountMenu() {
  const profile = useApp(s => s.profile);
  const signOut = useApp(s => s.signOut);
  const installable = useInstall(s => !!s.prompt);
  return (
    <Menu
      label="Account"
      align="end"
      trigger={
        <button type="button" className="avatar-btn" aria-label="Account">
          {profile?.picture ? <img src={profile.picture} alt="" referrerPolicy="no-referrer" /> : <span>{(profile?.name || '?').slice(0, 1).toUpperCase()}</span>}
        </button>
      }
      items={[
        { label: profile?.email ?? '', disabled: true, onSelect: () => undefined },
        'sep',
        { label: 'App settings', onSelect: () => navigate('#/settings') },
        ...(installable ? [{ label: 'Install app', onSelect: () => void useInstall.getState().install() }] : []),
        { label: 'Sign out', onSelect: () => void signOut() },
      ]}
    />
  );
}
