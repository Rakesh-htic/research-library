// The app's mark (2.9): an open book with a spark. Same drawing as public/favicon.svg; colours from tokens.css.
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="14" fill="var(--brand)" />
      <path d="M10 25c8-4.5 15.5-4 21 .5V52c-5.5-4.2-13-4.7-21-.5z" fill="var(--brand-page)" />
      <path d="M54 25c-8-4.5-15.5-4-21 .5V52c5.5-4.2 13-4.7 21-.5z" fill="var(--brand-page)" />
      <path d="M14 31.5c5-2 10-1.8 13.5.6M14 37.5c5-2 10-1.8 13.5.6M50 31.5c-5-2-10-1.8-13.5.6M50 37.5c-5-2-10-1.8-13.5.6" stroke="var(--brand-line)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M46 5.5q1.6 6.9 8.5 8.5q-6.9 1.6-8.5 8.5q-1.6-6.9-8.5-8.5q6.9-1.6 8.5-8.5z" fill="var(--brand-spark)" />
    </svg>
  );
}
