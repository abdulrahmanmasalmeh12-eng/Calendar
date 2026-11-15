# Calendar

Classday brings Google Classroom, Canvas, and personal assignment due dates together in one calendar. Sign in with an email and password to keep your calendar in your Supabase account and access it again from another device.

## Set up the app

1. Install Node.js 20.19+ or 22.12+.
2. Create a Supabase project at [supabase.com](https://supabase.com/).
3. In the Supabase project's SQL Editor, run the contents of [`supabase/schema.sql`](./supabase/schema.sql). This creates the assignments table and policies that restrict every account to its own data.
4. Copy [`.env.example`](./.env.example) to `.env.local` and fill in the project's URL and **publishable** key. Find them in the Supabase project's Connect dialog or API settings. Never put a `service_role` or secret key in this frontend app.
5. In Supabase **Authentication → URL Configuration**, add `http://localhost:5173` to the allowed redirect URLs.
6. In this folder, run:

   ```sh
   npm install
   npm run dev
   ```

7. Open the local URL printed by Vite, normally `http://localhost:5173`.

The `.env.local` file stays on your computer and is ignored by Git. Supabase email/password authentication remembers your session in the browser. Enable email confirmation in Supabase's authentication settings if you want to require confirmation before sign-in.

## Build and preview

```sh
npm run build
npm run preview
```

For production hosting, deploy the generated `dist/` folder and add your production domain to Supabase's allowed redirect URLs. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in your hosting provider's environment configuration before building.

## Deploy on Render

This repository includes a Render Blueprint in [`render.yaml`](./render.yaml). In the [Render dashboard](https://dashboard.render.com/), create a **New → Blueprint** from this GitHub repository and approve the `calendar` static site. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Render service's environment settings before deploying; the production build needs both values for account sign-in.

After Render gives you a site URL, add that URL to Supabase **Authentication → URL Configuration** as an allowed redirect URL. Add it as an authorized JavaScript origin in Google Cloud Console if you use Google Classroom sync.

## Connect Google Classroom

1. In Google Cloud Console, enable the Google Classroom API and configure its OAuth consent screen.
2. Create a Web application OAuth client ID and add the app's origin (for local development, `http://localhost:5173`) to its authorized JavaScript origins.
3. In Calendar, choose **Connect a class → Google Classroom**, enter the client ID, and sign in to Google.

Calendar requests read-only access to courses and coursework. Google access tokens are kept in memory only. The OAuth client ID is saved in this browser.

## Connect Canvas

1. In Canvas, open **Account → Settings → New Access Token** and create a token.
2. In Calendar, choose **Connect a class → Canvas**, enter your school's Canvas base URL and paste the token.

The Canvas token is kept in memory only and cleared when the tab closes. Calendar uses it from your browser to read courses and assignment due dates. Do not connect on a shared or public computer.

Synced assignments and personal assignments are stored in the signed-in user's Supabase account. Disconnecting or signing out does not delete the cloud calendar.
