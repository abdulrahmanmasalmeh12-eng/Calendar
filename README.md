# Classday

Classday brings Google Classroom, Canvas, and personal assignment due dates together in one calendar. Create an account with an email and password; the server hashes passwords, remembers sign-in with an HttpOnly cookie, and keeps each account's assignments separate. This uses the custom Node account pattern from [Blink.ai](https://github.com/abdulrahmanmasalmeh12-eng/blink-ai), adapted for Classday's calendar.

## Run locally

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. The development server includes the account and calendar API. For a production build:

```sh
npm run build
npm run preview
```

Or run it with the same Node server used by Render:

```sh
npm run build
npm start
```

## Accounts and saved calendars

No Supabase project, Google OAuth client, or other external account service is needed to create a Classday account. Passwords are hashed with Node.js `scrypt`; the server stores account records and assignments in `data/store.json`, and sends a random HttpOnly, SameSite cookie to remember the signed-in browser. The database file is excluded from Git.

This lightweight self-hosted account system does not send email verification or password-reset messages. If a password is forgotten, the account cannot currently be recovered. Use a unique password that you do not use for other services.

**Free Render storage is temporary.** Render's free service can sleep, restart, or redeploy with a fresh filesystem, which may erase accounts and calendars. Use a persistent database or disk before relying on this app for important records. Do not store sensitive information in a free deployment.

Accounts and assignments from the older Supabase version are not imported into this account store. Create a new account here; any old calendar data remains in its former Supabase project.

## Connect Google Classroom

In Google Cloud Console, enable the Google Classroom API and configure its OAuth consent screen. Create a Web application OAuth client ID and add the app's origin (for local development, `http://localhost:5173`; for Render, your deployed origin) to its Authorized JavaScript origins. In Classday, choose **Connect a class → Google Classroom** and enter the client ID. The Classroom access token is kept in memory only.

Google OAuth is only used for the optional Classroom connection; it is not required for Classday account sign-in.

## Connect Canvas

In Canvas, create an access token under **Account → Settings → New Access Token**. In Classday, choose **Connect a class → Canvas**, enter your school's Canvas base URL, and paste the token. The Canvas token is kept in memory only and cleared when the tab closes.

## Deploy on Render

The [`render.yaml`](./render.yaml) Blueprint builds the Vite app and serves the production files using Node.js. The free instance requires no external auth configuration, but its local filesystem is ephemeral as described above.
