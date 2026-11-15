# Classday

Classday combines Google Classroom, Canvas, and personal assignment due dates in one calendar. Sign in with Google and your calendar is stored in the private app-data area of your Google Drive, so it follows your account across devices.

## Run locally

1. Install Node.js 20.19+ or 22.12+.
2. Install dependencies and start the development server:

   ```sh
   npm install
   npm run dev
   ```

3. Open the local URL printed by Vite, normally `http://localhost:5173`.

To build and preview the production version:

```sh
npm run build
npm run preview
```

## Google setup

Create a Google Cloud project, enable the **Google Drive API** and **Google Classroom API**, and configure the OAuth consent screen. Create a **Web application** OAuth client ID and add each app address (for example `http://localhost:5173` and your Render URL) to its **Authorized JavaScript origins**.

The first time you sign in, Classday asks for the OAuth client ID. It is saved in that browser; alternatively, set `VITE_GOOGLE_CLIENT_ID` in `.env.local` before building. Sign-in requests the user's basic profile and the `drive.appdata` scope. Google Classroom access is requested separately when you connect that service. OAuth access tokens are kept in memory only and are not saved.

Calendar assignments are stored as a JSON file in the user's Google Drive `appDataFolder`, which is private to this app. Signing out clears in-memory access tokens but does not delete the Drive calendar. Signing in on another device with the same Google account loads the same assignments.

For OAuth consent screen testing, add the Google accounts that will use the app as test users. Google may require additional verification before an app in production can request certain Google API scopes.

## Connect Canvas

In Canvas, create an access token under **Account → Settings → New Access Token**. In Classday, choose **Connect a class → Canvas**, enter your school's Canvas base URL, and paste the token. The Canvas token is kept in memory only and cleared when the tab closes. Classday uses it from your browser to read courses and assignment due dates.

## Deploy on Render

The [`render.yaml`](./render.yaml) Blueprint builds the Vite app and serves the production files with Node.js. The first user can enter the Google OAuth client ID on the sign-in screen, or configure `VITE_GOOGLE_CLIENT_ID` in Render's environment settings and redeploy. Make sure the deployed site's exact origin is listed in the OAuth client's Authorized JavaScript origins.
