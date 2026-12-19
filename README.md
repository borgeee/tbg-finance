# TBG Finance

A private, offline budget tracker built as an installable PWA (Android via Chrome).
All data is stored on the device in IndexedDB; nothing is sent to a server.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your Wi-Fi IP)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ at http://localhost:4173
npm run icons      # regenerate app icons from public/icon.svg
```

## Stack
React 19 + TypeScript + Vite, Tailwind CSS v4, Dexie (IndexedDB), vite-plugin-pwa, lucide-react icons.

## Structure
- `src/lib/db.ts` – database schema and default categories/accounts
- `src/lib/` – dates, money formatting/parsing, currency setting, hash router, data hooks
- `src/components/` – shared UI, bottom nav, transaction row
- `src/lib/recurring.ts` – recurring rules: schedule maths and the engine that creates due transactions
- `src/lib/backup.ts`, `csv.ts`, `importer.ts` – JSON backup/restore, CSV export, bank CSV parsing
- `src/lib/lock.ts` – PIN lock (salted PBKDF2 hash in localStorage; a privacy screen, not encryption)
- `src/lib/sync.ts`, `google.ts` – Google Drive sync: one JSON file in the user's private Drive app folder, merged per record (newest change wins, deletions remembered); Google sign-in by redirect
- `src/lib/due.ts`, `calendar.ts` – due dates for bills, and optional reminders in a Google Calendar the app creates (`calendar.app.created` scope; needs the Google Calendar API enabled in the Cloud project)
- `src/lib/alerts.ts` – budget alerts at 80%/100% (in-app toasts, optional phone notifications)
- `src/screens/` – Home, Activity (search/filters), Insights (charts), Budgets, Add/Edit transaction, Settings, Categories, Accounts, Recurring, Backup & import, Import, App lock

Amounts are stored as integer cents. Budgets are a monthly limit stored on each expense category.

## Roadmap
- **Phase 1 (done):** transactions, categories, accounts, monthly budgets, dashboard
- **Phase 2 (done):** Insights charts, search and filters, recurring transactions
- **Sync (done):** Google Drive sync between phone and laptop (Google Cloud project `tbg-finance`, OAuth client in testing mode)
- **Phase 3 (done):** JSON backup/restore, CSV export, bank CSV import, PIN lock, budget alerts, backup reminder
