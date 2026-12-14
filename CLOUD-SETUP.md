# v3.4 Cloud Sync preview

This development branch keeps main/v3.3 unchanged. Cloud sync is disabled until configured. All 365 grids and original local storage keys are preserved. Guest mode uses the original saves; signed-in saves have a separate per-account namespace.

## Setup
1. Create a Supabase project at https://supabase.com/dashboard (choose a suitable region, e.g. EU). Keep the database password private.
2. Run `supabase-schema.sql` once in the new project's SQL Editor. The RPC requires a signed-in user and scopes each read/write to auth.uid(). No direct table access is granted.
3. In Authentication > URL Configuration, set Site URL to https://gibbothegreat.github.io/gibwordsearch/ and add that exact URL to allowed redirects. Enable email/password. Keep email confirmation enabled; configure SMTP and test sign-up/reset before public rollout.
4. Set only the project URL and publishable key in cloud-config.js. Never expose secret/service-role keys or database credentials. The Supabase SDK loads from jsDelivr when online; local guest mode needs no network. For production, pin and review the SDK version or self-host it.
5. Deploy to a test HTTPS origin (add its redirect URL), verify sign-up, confirmation, reset, sign-in, guest import, sync across two browsers, offline changes, conflict resolution, and isolation between two different accounts. Confirm existing guest saves are retained. Sign out on a shared device. Merge to main only after verification.

## Behaviour
- Sign in on both devices. Choose the same puzzle; its found words, elapsed time, hints and best time sync. Daily streak records and display preferences also sync.
- Guest import copies only keys absent in the signed-in account, without erasing guest saves. First sync before importing to discover existing cloud records; concurrent changes are caught by revision checks.
- Sync every 20 seconds while visible, on reconnection, or via Sync now. Account local data is retained offline. Conflicting edits to the same key require explicit Keep this device or Use cloud saves; unrelated keys sync independently. Resets and best times are included. Not real-time collaborative play.
- Cloud account data remains in local browser storage after sign-out for later use by that account; shared browser users with developer tools can access locally cached data. Cloud data is account-scoped on the server. Sign-out does not erase offline saves. Do not use shared devices for sensitive information.
- Before commercial launch: review privacy notice, retention/deletion process, email delivery, abuse/rate limits, browser storage limits, and hosting costs. Backend and cross-device tests are outstanding.

## Hosted preview
The preview is available at https://gibbothegreat.github.io/gibwordsearch/cloud-preview/ when Pages deploys. Add that exact URL to Supabase's allowed redirects; keep the existing root Site URL. The preview has a separate service worker cache; root v3.3 is unchanged. The two paths share browser origin and guest local saves intentionally, allowing import without removing the original local data. Test with project owner email; configure production SMTP before launch. No service-role key is used.
