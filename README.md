# FORGE — Backend Setup Guide
> For your CTO / technical co-founder. Read this top to bottom.

---

## What's Been Built

| File | What it does |
|---|---|
| `supabase/schema.sql` | All 9 database tables + security + indexes |
| `lib/supabaseClient.js` | DB connection + auth helper |
| `lib/ai.js` | All 5 Claude AI functions (prompts + API calls) |
| `pages/api/ai/generate-plan.js` | Generates workout + meal plan on signup |
| `pages/api/ai/analyze.js` | Gains leak detector + weekly recalibration |
| `pages/api/checklist/index.js` | Daily checklist (get + check off items) |
| `pages/api/sessions/index.js` | Log and fetch workout sessions |
| `pages/api/progress/index.js` | Body metrics + strength PR tracking |

---

## Step 1 — Create a Next.js Project

```bash
npx create-next-app@latest forge --js --no-tailwind --no-src-dir --no-app
cd forge
npm install @supabase/supabase-js
```

Then copy all the files from this folder into your new project.

---

## Step 2 — Set Up Supabase

1. Go to [supabase.com](https://supabase.com) → Create new project
2. Wait for it to provision (~2 minutes)
3. Go to **SQL Editor** → New Query
4. Paste the entire contents of `supabase/schema.sql`
5. Click **Run** — all 9 tables get created
6. Go to **Settings → API** → copy your Project URL and keys

---

## Step 3 — Get Your Claude API Key

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Sign up / log in
3. Go to **API Keys** → Create new key
4. Copy it — you only see it once

---

## Step 4 — Environment Variables

```bash
cp .env.example .env.local
```

Open `.env.local` and fill in:
- `NEXT_PUBLIC_SUPABASE_URL` — from Supabase Settings → API
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — from Supabase Settings → API
- `SUPABASE_SERVICE_ROLE_KEY` — from Supabase Settings → API (keep secret!)
- `ANTHROPIC_API_KEY` — from Anthropic Console

---

## Step 5 — Run Locally

```bash
npm run dev
```

App runs at `http://localhost:3000`

---

## API Reference

### Auth
All routes require: `Authorization: Bearer <supabase_jwt_token>`
The JWT comes from Supabase Auth when the user logs in.

### Endpoints

#### Generate plan (call once after onboarding)
```
POST /api/ai/generate-plan
```
No body needed — reads from user's profile in DB.

#### Get today's checklist
```
GET /api/checklist
```

#### Check off a checklist item
```
POST /api/checklist
Body: { checklist_id, item_id, completed: true }
```

#### Log a workout session
```
POST /api/sessions
Body: {
  day_label: "Monday — Push Day",
  week_number: 1,
  duration_mins: 65,
  energy_level: 8,
  rpe_avg: 7.5,
  sleep_last_night: 7.5,
  stress_today: 4,
  pre_workout_meal: true,
  exercises: [...],
  notes: "Felt great"
}
```

#### Get recent sessions
```
GET /api/sessions?days=14
```

#### Log progress (body metrics / strength)
```
POST /api/progress
Body: { weight_kg, bench_press_1rm, squat_1rm, ... }
```

#### Run gains leak detection
```
POST /api/ai/analyze
Body: { action: "gains_leak" }
```

#### Run weekly recalibration
```
POST /api/ai/analyze
Body: { action: "recalibrate", week_number: 2 }
```

---

## Cost Estimate (Claude API)

| Action | Approx tokens | Cost |
|---|---|---|
| Generate workout plan | ~5,000 | ~$0.015 |
| Generate meal plan | ~4,000 | ~$0.012 |
| Daily checklist | ~1,500 | ~$0.005 |
| Gains leak analysis | ~3,000 | ~$0.009 |
| Weekly recalibration | ~4,000 | ~$0.012 |
| **Total per user onboarding** | **~18,000** | **~$0.054** |

At 100 users: ~$5.40 in AI costs for all initial plan generations.
Weekly recalibration for 100 users: ~$1.20/week.

---

## Deploy to Vercel (Free)

```bash
npm install -g vercel
vercel
```

Then add your environment variables in the Vercel dashboard under
**Project Settings → Environment Variables**.

---

## Questions?
Ask your AI co-founder (Claude) anything you don't understand.
Paste any error you get and it'll help you fix it.
