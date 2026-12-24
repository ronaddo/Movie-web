# CineHub Movie Web App

A responsive movie discovery website with an admin dashboard, manual movie management, and an optional scheduled metadata importer.

## Important content / copyright note

The importer searches Internet Archive's movie metadata and saves candidates as **drafts only**. It does not download or rehost movie files and does not automatically publish them. A `licenseurl` or rights description is only a screening hint, not proof that a particular upload is lawful or that commercial/public embedding is permitted. An administrator must inspect the source item's rights statement and playback terms before publishing. Add only titles and viewing links you are authorized to share. The public site links viewers to the original source.

## Requirements

- Node.js 18+
- A free Supabase project
- A hosting provider that supports Node.js (for example, a free-tier service where available)

## 1. Create the database

1. Create a Supabase project.
2. Open **SQL Editor**.
3. Paste and run `supabase/schema.sql`.
4. In **Authentication → Users**, create your administrator account.
5. Copy that account's UUID.
6. In SQL Editor run:

```sql
insert into public.profiles (id, role)
values ('YOUR-AUTH-USER-UUID', 'admin')
on conflict (id) do update set role = 'admin';
```

Do not share the service-role key or administrator password.

## 2. Configure the app

1. Copy `.env.example` to `.env`.
2. Fill in your Supabase Project URL, anon/public key, and service-role key.
3. Keep `.env` private. Never put the service-role key in browser JavaScript or commit it to a public repository.
4. Install and run:

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## 3. Deploy

Push the project to a private or public Git repository. Create a Node web service on your hosting provider:
- Build command: `npm install`
- Start command: `npm start`
- Add the environment variables from `.env.example` in the provider's dashboard.

Free hosting limits and sleep/usage policies can change. A free-tier host may sleep when idle; scheduled jobs only run while the Node process is running. For reliable daily imports, use a scheduled job/cron service or Supabase scheduled functions.

## 4. Use the admin panel

1. Open the website and choose **Admin**.
2. Sign in using the Supabase admin user.
3. Select **Import candidates** to find metadata candidates.
4. Review each title, source page, rights statement, and playback terms.
5. Edit details if needed, then publish only after verification.
6. Use **Add movie** to create a listing manually. The listing is saved as a draft first.

## 5. Automatic candidate discovery

Set `AUTO_IMPORT=true` in the hosting environment to check once daily at 05:00 server time. The importer only adds new draft candidates; it never publishes automatically.

## Notes

- This starter does not include paid APIs, copyrighted movie scraping, torrent links, or unauthorized video hosting.
- The app currently has a public catalogue and admin panel; visitor accounts and watch-history features are not included.
- The Supabase free tier has quotas and policies. Check current provider terms before launch.
