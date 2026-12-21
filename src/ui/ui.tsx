// Small styled wrappers around Radix primitives. All styling via tokens (ui.css).
import { Ico, X } from './icons';
import * as RDialog from '@radix-ui/react-dialog';
import * as RMenu from '@radix-ui/react-dropdown-menu';
import * as RTip from '@radix-ui/react-tooltip';
import * as RPop from '@radix-ui/react-popover';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import './ui.css';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...rest }, ref) {
  return <button ref={ref} type={type} className={`btn btn-${variant} btn-${size} ${className}`} {...rest} />;
});

export function Dialog(props: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <RDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="dlg-overlay" />
        <RDialog.Content className={`dlg${props.wide ? ' dlg-wide' : ''}`} aria-describedby={props.description ? undefined : undefined}>
          <RDialog.Title className="dlg-title">{props.title}</RDialog.Title>
          {props.description ? <RDialog.Description className="dlg-desc">{props.description}</RDialog.Description> : <RDialog.Description className="sr-only">{props.title}</RDialog.Description>}
          <div className="dlg-body">{props.children}</div>
          {props.footer && <div className="dlg-foot">{props.footer}</div>}
          <RDialog.Close asChild>
            <button type="button" className="dlg-x" aria-label="Close">
              <Ico icon={X} />
            </button>
          </RDialog.Close>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean } | 'sep';
export function Menu(props: { trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'end'; label?: string }) {
  return (
    <RMenu.Root>
      <RMenu.Trigger asChild>{props.trigger}</RMenu.Trigger>
      <RMenu.Portal>
        <RMenu.Content className="menu" align={props.align ?? 'end'} sideOffset={4} aria-label={props.label}>
          {props.items.map((it, i) =>
            it === 'sep' ? (
              <RMenu.Separator key={i} className="menu-sep" />
            ) : (
              <RMenu.Item key={i} className={`menu-item${it.danger ? ' danger' : ''}`} disabled={it.disabled} onSelect={it.onSelect}>
                {it.label}
              </RMenu.Item>
            ),
          )}
        </RMenu.Content>
      </RMenu.Portal>
    </RMenu.Root>
  );
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <RTip.Root delayDuration={300}>
      <RTip.Trigger asChild>{children}</RTip.Trigger>
      <RTip.Portal>
        <RTip.Content className="tip" sideOffset={4}>
          {text}
        </RTip.Content>
      </RTip.Portal>
    </RTip.Root>
  );
}
export const TipProvider = RTip.Provider;

/** "3 min ago", "2 days ago", "12 Nov 2026" */
export function ago(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'never';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.round(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Popover(props: { trigger: ReactNode; children: ReactNode; label: string; align?: 'start' | 'center' | 'end'; open?: boolean; onOpenChange?: (o: boolean) => void; wide?: boolean }) {
  return (
    <RPop.Root {...(props.open !== undefined ? { open: props.open } : {})} {...(props.onOpenChange ? { onOpenChange: props.onOpenChange } : {})}>
      <RPop.Trigger asChild>{props.trigger}</RPop.Trigger>
      <RPop.Portal>
        <RPop.Content className={props.wide ? 'pop pop-wide' : 'pop'} align={props.align ?? 'start'} sideOffset={6} aria-label={props.label}>
          {props.children}
        </RPop.Content>
      </RPop.Portal>
    </RPop.Root>
  );
}
