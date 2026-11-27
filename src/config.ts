// App configuration. Everything here is PUBLIC (the repo is public): never put a secret here.
// The OAuth Client ID is not a secret; Google only accepts it from the authorised JavaScript origins.

/** Google OAuth 2.0 Client ID (Web application). See docs/GOOGLE_SETUP.md. */
const DEFAULT_CLIENT_ID = '661414679404-974kiffjfuf50htmfmap6rf5283ald7d.apps.googleusercontent.com';
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;

/** Only drive.file: the app sees only the files it created itself. */
export const GOOGLE_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';

/** Root folder in My Drive. */
export const ROOT_FOLDER_NAME = 'Research Library';

export const APP_VERSION: string = __APP_VERSION__;
export const BUILD_DATE: string = __BUILD_DATE__;
