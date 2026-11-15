# Classday

A small, browser-based calendar for due dates from Google Classroom and Canvas. It also supports personal assignments, a month calendar, an upcoming agenda, and source filters.

## Run locally

Google sign-in requires a web origin, so serve these files over localhost instead of opening `index.html` directly:

1. Install Python if it is not already available.
2. From this folder, run `python -m http.server 8000`.
3. Open `http://localhost:8000`.

No package installation or build step is required.

## Connect Google Classroom

1. In Google Cloud Console, create a project and enable the **Google Classroom API**.
2. Configure the OAuth consent screen for your account or organization.
3. Create an OAuth client ID for a **Web application**, with `http://localhost:8000` as an authorized JavaScript origin.
4. In Classday, choose **Connect a class → Google Classroom**, paste the client ID, and continue with Google.

Classday requests read-only access to courses and coursework. Your Google access token is kept in memory and is cleared when you close the tab. The OAuth client ID is saved in this browser for convenience.

## Connect Canvas

1. In Canvas, open **Account → Settings → New Access Token** and create a token.
2. In Classday, choose **Connect a class → Canvas**, enter your school's Canvas base URL (for example, `https://yourcollege.instructure.com`) and paste the token.

The Canvas token is kept in memory and is cleared when you close the tab. Classday uses it from your browser to read courses and assignment due dates. Do not use a shared or public computer for a Canvas connection.

## Local data

Synced assignment details and personal assignments are stored in this browser's local storage. Tokens are not stored. Sync again to refresh imported assignments; syncing replaces that provider's previous imported assignments while preserving personal assignments and the other provider's assignments.
