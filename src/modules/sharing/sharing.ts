// Sharing (2.6): a database folder shared through Google Drive. Roles are Drive's.
export const roleLabel = (role: string) =>
  role === 'owner' ? 'Owner' : role === 'organizer' || role === 'fileOrganizer' ? 'Manager' : role === 'writer' ? 'Editor' : 'Viewer';
export const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());
export const errText = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/invalidSharingRequest|not a valid|no Google account/i.test(m)) return 'Google could not share with this address. Is it a Google account?';
  if (/403/.test(m)) return 'Not allowed: only people who can edit can share.';
  return m;
};
