# Google Cloud setup

One-time setup. It gives the app a **Client ID** so it can sign you in and save to your Google Drive.

- Time: about 10 minutes.
- Cost: free.
- Verification: not needed, because the app stays in **Testing** mode with you as the only test user.

You need:
- your GitHub username (for this repo: `rakesh-htic`), so the app URL is `https://rakesh-htic.github.io/research-library/`
- the Google account whose Drive will hold the data

---

## 1. Create a project
1. Open <https://console.cloud.google.com/>.
2. Top bar → project picker → **New project**.
3. Name: `Research Library`. Organisation: *No organisation* (or your own). **Create**.
4. Make sure the new project is selected in the top bar.

## 2. Enable the Google Drive API
1. Menu ☰ → **APIs & Services → Library**.
2. Search **Google Drive API** → open it → **Enable**.

## 3. OAuth consent screen
In newer consoles this is **Google Auth Platform**; in older ones it is **APIs & Services → OAuth consent screen**.

1. **Get started** / **Configure consent screen**.
2. App information:
   - App name: `Research Library`
   - User support email: your Gmail
3. Audience: **External**. **Do not publish**: leave the status as **Testing**.
4. Contact information: your Gmail. Agree to the policy → **Create**.
5. **Data access** (or **Scopes**) → **Add or remove scopes**. Tick these four:

   | Scope | Kind |
   |---|---|
   | `openid` | non-sensitive |
   | `.../auth/userinfo.email` | non-sensitive |
   | `.../auth/userinfo.profile` | non-sensitive |
   | `.../auth/drive.file` | non-sensitive |

   `drive.file` means the app sees **only the files it created**. For sharing with a group, add `drive` too (section 7); the app asks for it only when someone turns sharing on.
   **Update** → **Save**.
6. **Audience → Test users** → **Add users** → your Gmail → **Save**.

> **The 1-hour pass:** Google's browser sign-in gives a pass that lasts 1 hour, and renewing it needs a small Google window. The app never opens that window by itself: after an hour, sync pauses quietly (*Sync paused · Resume*), your edits wait on this device, and one click on **Resume** renews it.
>
> Testing mode note: Google may ask you to sign in again after about 7 days. That is normal for apps in Testing mode. Your data stays safe in the browser and in Drive.

## 4. Create the OAuth Client ID
1. **Clients** (or **APIs & Services → Credentials**) → **Create client** / **Create credentials → OAuth client ID**.
2. Application type: **Web application**. Name: `Research Library web`.
3. **Authorised JavaScript origins** → add both:
   - `https://rakesh-htic.github.io`
   - `http://localhost:5173`

   Use the origin only: no path, no trailing slash.
4. **Authorised redirect URIs**: leave empty. The app uses the token popup flow.
5. **Create**.
6. Copy the **Client ID**. It looks like `1234567890-abc…xyz.apps.googleusercontent.com`.
   - You can **ignore the client secret**. The app never uses it, and it must never go into this repo.

## 5. Give the Client ID to the app
The Client ID is public, not a secret: Google only accepts it from the two origins above.

- **Normal way:** send it to Claude, or paste it into `src/config.ts` as `DEFAULT_CLIENT_ID`, then commit.
- Optional local override: copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID=…`. `.env.local` is gitignored.

## 6. Check
1. `npm run dev` → <http://localhost:5173/research-library/> → **Sign in with Google**.
2. Google shows "Google hasn't verified this app". This is expected for Testing mode: **Continue**.
3. On “Research Library wants access”, **tick the Google Drive box** (“See, edit, create and delete only the specific Google Drive files you use with this app”), or click **Select all**, then **Continue**.
4. **Research Library** should appear in My Drive.

## 7. Sharing with your group (2.6)
A shared database lives in the owner's Drive. Colleagues' copies of the app must see files *other people* created there, which `drive.file` doesn't allow. So sharing uses the full Drive permission, **asked only when someone clicks *Allow and share…* or *Find databases shared with me***. Solo use stays on `drive.file`.

The app still only reads and writes its own *Research Library* files; the permission is broader than what it uses.

1. **Data access** (or **Scopes**) → **Add or remove scopes** → tick `.../auth/drive` (*See, edit, create and delete all of your Google Drive files*, a **restricted** scope) → **Update** → **Save**.
2. Then **either**:
   - **Publish without review (what this project uses, since 2.6.1):** **Branding** → home page `https://rakesh-htic.github.io/research-library/`, privacy policy `…/research-library/privacy.html`, authorized domain `rakesh-htic.github.io` → **Save**; **Audience → Publish app → Confirm**. No tester list and no 7-day re-sign-in. Each new person sees “Google hasn't verified this app” → *Advanced → Go to Research Library (unsafe)* → **Allow**. Limit: 100 different users over the project's lifetime. Ignore *Submit for verification* (paid security review). If Google ever blocks sign-in, **Audience → Back to testing** and use the tester list below.
   - **Or stay in Testing:** **Audience → Test users → Add users** → every colleague's Google address (up to 100) → **Save**. Someone not on the list gets `Error 403: access_denied`.

In the app:
- **Owner:** open the database → **Settings → Sharing → Allow and share…** → invite by email as **Editor** or **Viewer**. Google emails them.
- **Colleague:** sign in → Home → **Find databases shared with me** → **Add to my databases**.
- Each person sees Google's “hasn't verified this app” notice once: **Continue**, then tick the Drive box.
- **Shared Drives:** with full access, *New database* offers **Where: Shared Drive …**. Everyone in that Shared Drive can open it.

## Troubleshooting
| Message | Fix |
|---|---|
| `Error 400: redirect_uri_mismatch` / `origin_mismatch` | The page origin is not in *Authorised JavaScript origins*. Check for typos, `http` vs `https`, or a trailing `/`. Changes can take about 5 minutes. |
| `Error 403: access_denied` | Your Gmail is not in **Test users**. For sharing: the colleague is not in **Test users**, or the `drive` scope is missing (section 7). |
| “Google Drive access was not allowed” / `insufficient authentication scopes` | The Drive checkbox was unticked on the consent screen. Sign in again and tick it. |
| Popup closes, nothing happens | Allow pop-ups for the site. |
| `idpiframe_initialization_failed` | Third-party cookies blocked for `accounts.google.com`. Allow them for this site. |
