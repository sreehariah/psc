# SI PSC Prep — Kerala Sub Inspector

A lightweight, installable **PWA** for Kerala PSC Sub Inspector preparation:

- 📚 **Practice** by topic or mixed sets (works offline after first load)
- 🧠 **Spaced repetition** (SM-2) — the app resurfaces questions right before you'd forget them
- 🔮 **Prediction engine** — ranks topics by *likelihood-to-appear × your weakness* so you study the highest-yield material first
- ⏰ **Revision reminders** — local + server-sent Web Push (even when the app is closed)
- 📲 **Installable** on Android/desktop; **free hosting** on GitHub Pages + Supabase

No build step. Frontend is plain ES-module JavaScript. Backend is 100% Supabase (Postgres + Auth + Edge Functions + `pg_cron`) — **no Render / no separate server, no cold starts**.

```
index.html              app shell
css/styles.css          styling (dark, mobile-first)
js/config.js            ← put your Supabase keys here
js/store.js             Supabase client + all data access + SM-2 scheduling
js/app.js               UI, router, quiz engine
js/notifications.js     service worker + Web Push
sw.js                   offline cache + push display
manifest.webmanifest    PWA manifest
data/questions.json     seed questions (edit / expand this)
scripts/build-seed.cjs   questions.json → supabase/seed.sql
supabase/schema.sql     tables, RLS, prediction view + ranking RPC
supabase/seed.sql       generated seed (run after schema.sql)
supabase/cron.sql       schedules the reminder function
supabase/functions/     Edge Functions: send-reminders, explain (optional AI)
.github/workflows/      GitHub Pages deploy
```

## The prediction model (how "expected questions" works)

It is a transparent, tunable score — not a black box — computed per user by the
`my_topic_ranking()` SQL function:

```
score(topic) =  0.9·freq(past-year questions)      -- appears often
              + 1.2·recency(how recent)            -- recently trending
              + 1.5·syllabus_weight                -- officially important
              - 1.3·your_accuracy(topic)           -- you're weak here
              + 0.4·(never studied?)               -- unseen boost
```

Higher score = study this next. Tune the weights in `supabase/schema.sql`.
The quality of the `freq`/`recency` terms depends on importing **real past-year
questions** tagged with `source:"pyq"` and a `year`.

---

## Setup (about 15 minutes)

### 1. Create the Supabase project
1. [supabase.com](https://supabase.com) → New project (free tier). Save the DB password.
2. **Project Settings → API**: copy the **Project URL** and the **anon public** key.
3. Paste them into [`js/config.js`](js/config.js). Also set `BASE_PATH`:
   - GitHub Pages project site → `'/<your-repo-name>/'` (e.g. `'/psc/'`)
   - Custom domain or user site → `'/'`

### 2. Create the database
In **Supabase Studio → SQL Editor**, run in order:
1. `supabase/schema.sql`
2. `node scripts/build-seed.cjs` locally, then run the generated `supabase/seed.sql`

### 3. (Optional) Email auth settings
**Authentication → Providers → Email**: for quick testing turn *off* "Confirm email"
so you can sign in immediately. Add Google provider later if you want one-tap login.

### 4. Run locally
Because it uses ES modules, serve over HTTP (not `file://`):
```bash
npx serve .        # or: python3 -m http.server 8000
```
Open the URL, create an account, and try a set.

### 5. Deploy to GitHub Pages
```bash
git add -A && git commit -m "SI PSC Prep PWA" && git push
```
Then **repo → Settings → Pages → Source: GitHub Actions**. The included workflow
publishes on every push to `main`. Your app lives at
`https://<user>.github.io/<repo>/`.

> Install on Android: open the site in Chrome → menu → **Install app**.

---

## Reminders / Web Push (optional but recommended)

Local reminders fire while the installed app window is open. For reminders when the
app is **closed**, set up Web Push:

1. Generate VAPID keys:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Put the **public** key in `js/config.js` (`VAPID_PUBLIC_KEY`).
3. Install the Supabase CLI, then:
   ```bash
   supabase functions deploy send-reminders --no-verify-jwt
   supabase secrets set \
     VAPID_PUBLIC_KEY=<public> \
     VAPID_PRIVATE_KEY=<private> \
     VAPID_SUBJECT=mailto:you@example.com
   ```
4. Edit `supabase/cron.sql` (fill in your project ref + service-role key) and run it
   in the SQL Editor. It calls the function every minute; the function only pushes to
   users whose reminder time matches the current minute in their timezone.
5. In the app → **Plan** tab → set reminder times → **Enable push reminders**.

---

## Optional: "Explain with AI" button

`supabase/functions/explain` proxies to the Claude API so your key never touches the
browser. Deploy it and set `ANTHROPIC_API_KEY`, then wire a button in the quiz view
to `supabase.functions.invoke('explain', { body: {...} })`. Costs are tiny because it
only runs when the user taps "explain".

---

## Adding real past-year questions

Two ways:

- **In-app:** Plan tab → *Import questions (JSON)* → paste an array (unknown topics are
  auto-created). Use `"source":"pyq"` and a `"year"` so the predictor can use them.
- **Bulk:** add them to `data/questions.json`, run `node scripts/build-seed.cjs`, and run
  the new `supabase/seed.sql`.

Question shape:
```json
{
  "topic": "Kerala History",
  "q": "…?",
  "options": ["a", "b", "c", "d"],
  "answer": 0,
  "explanation": "…",
  "difficulty": 2,
  "year": 2022,
  "source": "pyq"
}
```

> ⚠️ The included questions are **practice placeholders** for syllabus coverage, not
> verified exam papers. Replace them with real past-year questions for best results.
