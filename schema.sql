-- ═══════════════════════════════════════════════════════════
-- FORGE — Database Schema
-- Run this entire file in your Supabase SQL Editor
-- Go to: supabase.com → your project → SQL Editor → New Query
-- ═══════════════════════════════════════════════════════════

create extension if not exists "uuid-ossp";

-- ─────────────────────────────────────────────────────────────
-- 1. PROFILES
-- Created automatically when a user signs up (see trigger below)
-- Stores all the personal + fitness data we collect at onboarding
-- ─────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),

  -- Basic info
  full_name text,
  age int,
  gender text check (gender in ('male', 'female', 'other')),

  -- Body metrics
  weight_kg numeric(5,2),
  height_cm numeric(5,2),
  body_fat_pct numeric(4,2),
  activity_level text check (activity_level in (
    'sedentary', 'light', 'moderate', 'active', 'very_active'
  )),

  -- Training profile
  experience_level text check (experience_level in (
    'beginner', 'intermediate', 'advanced'
  )),
  training_modality text check (training_modality in (
    'gym', 'calisthenics', 'hybrid'
  )),
  days_per_week int check (days_per_week between 1 and 7),
  session_duration_mins int,
  primary_goal text check (primary_goal in (
    'muscle_gain', 'fat_loss', 'recomp', 'strength', 'endurance', 'general_fitness'
  )),
  weak_muscle_groups text[],   -- e.g. ['chest', 'hamstrings']
  injury_history text,
  equipment_available text[],  -- e.g. ['barbell', 'dumbbells', 'pull_up_bar']

  -- Lifestyle
  sleep_hours_avg numeric(3,1),
  stress_level int check (stress_level between 1 and 10),
  daily_steps_avg int,

  -- Nutrition
  diet_type text check (diet_type in (
    'omnivore', 'vegetarian', 'vegan', 'keto', 'paleo', 'other'
  )),
  food_allergies text[],
  meals_per_day int,
  budget_per_day_inr int,

  -- Status
  onboarding_complete boolean default false,
  active_workout_plan_id uuid,
  active_meal_plan_id uuid
);

-- ─────────────────────────────────────────────────────────────
-- 2. WORKOUT PLANS
-- AI generates an 8-week plan stored as structured JSON
-- ─────────────────────────────────────────────────────────────
create table public.workout_plans (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now(),

  week_number int default 1,
  total_weeks int default 8,
  status text check (status in ('active', 'completed', 'archived')) default 'active',

  plan_data jsonb not null,
  -- plan_data structure:
  -- {
  --   split_name: "Push Pull Legs",
  --   weeks: [{
  --     week: 1,
  --     days: [{
  --       day: "Monday",
  --       focus: "Push",
  --       exercises: [{
  --         name: "Bench Press",
  --         sets: 4, reps: "6-8", rest_secs: 120,
  --         weight_scheme: "75% 1RM",
  --         progression_note: "Add 2.5kg when all reps hit top of range"
  --       }]
  --     }]
  --   }]
  -- }

  ai_reasoning text,  -- why the AI chose this plan
  generated_by_ai boolean default true
);

-- ─────────────────────────────────────────────────────────────
-- 3. MEAL PLANS
-- AI generates a weekly meal plan with dynamic macros
-- ─────────────────────────────────────────────────────────────
create table public.meal_plans (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now(),

  status text check (status in ('active', 'archived')) default 'active',

  -- Macro targets (base)
  calories_target int,
  protein_g int,
  carbs_g int,
  fats_g int,

  -- Training day vs rest day macros
  training_day_calories int,
  rest_day_calories int,

  plan_data jsonb not null,
  -- plan_data structure:
  -- {
  --   days: [{
  --     day: "Monday",
  --     is_training_day: true,
  --     meals: [{
  --       name: "Breakfast",
  --       time: "8:00 AM",
  --       foods: [{
  --         name: "Oats", quantity: "80g",
  --         calories: 300, protein_g: 10, carbs_g: 54, fats_g: 6
  --       }],
  --       meal_macros: { calories, protein_g, carbs_g, fats_g }
  --     }],
  --     day_macros: { calories, protein_g, carbs_g, fats_g }
  --   }]
  -- }

  generated_by_ai boolean default true
);

-- ─────────────────────────────────────────────────────────────
-- 4. WORKOUT SESSIONS (what the user actually did)
-- ─────────────────────────────────────────────────────────────
create table public.workout_sessions (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  plan_id uuid references public.workout_plans(id),
  created_at timestamptz default now(),

  session_date date default current_date,
  day_label text,       -- e.g. "Monday — Push Day"
  week_number int,

  -- Performance
  duration_mins int,
  energy_level int check (energy_level between 1 and 10),
  rpe_avg numeric(3,1), -- Rate of Perceived Exertion (1-10)
  completed boolean default false,

  -- Recovery context (logged at session time)
  sleep_last_night numeric(3,1),
  stress_today int check (stress_today between 1 and 10),
  pre_workout_meal boolean default false,

  notes text,

  exercises jsonb default '[]'
  -- exercises structure:
  -- [{
  --   name: "Bench Press",
  --   sets: [{ reps: 8, weight_kg: 80, rpe: 7.5, completed: true }],
  --   notes: "Felt strong today"
  -- }]
);

-- ─────────────────────────────────────────────────────────────
-- 5. DAILY CHECKLIST
-- One row per user per day. Items are stored as JSON array.
-- ─────────────────────────────────────────────────────────────
create table public.daily_checklists (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  checklist_date date default current_date,
  created_at timestamptz default now(),

  items jsonb not null default '[]',
  -- items structure:
  -- [{
  --   id: "hydration_2l",
  --   category: "hydration",      -- nutrition | hydration | training | recovery | sleep | mindset
  --   label: "Drink 2.5L of water",
  --   completed: false,
  --   completed_at: null
  -- }]

  completion_pct int default 0,  -- 0-100
  notes text,

  unique(user_id, checklist_date)
);

-- ─────────────────────────────────────────────────────────────
-- 6. PROGRESS LOGS
-- Body metrics, strength PRs, measurements — logged periodically
-- ─────────────────────────────────────────────────────────────
create table public.progress_logs (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  logged_at timestamptz default now(),
  log_date date default current_date,

  -- Body composition
  weight_kg numeric(5,2),
  body_fat_pct numeric(4,2),

  -- Strength 1RMs (kg)
  bench_press_1rm numeric(6,2),
  squat_1rm numeric(6,2),
  deadlift_1rm numeric(6,2),
  overhead_press_1rm numeric(6,2),
  pullups_max_reps int,

  -- Calisthenics milestones
  muscle_up boolean default false,
  front_lever_secs int,
  planche_secs int,

  -- Body measurements (cm)
  chest_cm numeric(5,2),
  waist_cm numeric(5,2),
  hips_cm numeric(5,2),
  bicep_cm numeric(5,2),
  thigh_cm numeric(5,2),

  -- Wellbeing snapshot
  energy_level int check (energy_level between 1 and 10),
  mood int check (mood between 1 and 10),
  recovery_quality int check (recovery_quality between 1 and 10),

  notes text,
  photo_url text
);

-- ─────────────────────────────────────────────────────────────
-- 7. MEAL LOGS (daily food tracking)
-- ─────────────────────────────────────────────────────────────
create table public.meal_logs (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  logged_at timestamptz default now(),
  log_date date default current_date,

  meal_name text check (meal_name in ('breakfast', 'lunch', 'dinner', 'pre_workout', 'post_workout', 'snack')),

  foods jsonb not null default '[]',
  -- foods structure:
  -- [{
  --   name: "Chicken Breast",
  --   quantity_g: 150,
  --   calories: 247, protein_g: 46, carbs_g: 0, fats_g: 5
  -- }]

  total_calories int,
  total_protein_g int,
  total_carbs_g int,
  total_fats_g int,

  on_plan boolean default true,  -- was this meal part of their plan?
  notes text
);

-- ─────────────────────────────────────────────────────────────
-- 8. GAINS LEAK REPORTS
-- AI analyzes patterns in logs and flags what's hurting progress
-- ─────────────────────────────────────────────────────────────
create table public.gains_leak_reports (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now(),

  overall_risk text check (overall_risk in ('high', 'medium', 'low', 'none')),
  summary text,

  leaks jsonb not null default '[]',
  -- leaks structure:
  -- [{
  --   pattern: "Chronic sleep deficit on training days",
  --   severity: "high",
  --   frequency: "5 out of 7 training days",
  --   impact: "Estimated 20-30% reduction in strength output and muscle protein synthesis",
  --   fix: "Target 7.5-8 hours. Set a hard 10:30 PM bedtime on training day eves.",
  --   data_points: ["avg 5.2h sleep on training days", "performance drops 18% after <6h sleep"]
  -- }]

  analysis_start_date date,
  analysis_end_date date,
  sessions_analyzed int,
  checklists_analyzed int
);

-- ─────────────────────────────────────────────────────────────
-- 9. RECALIBRATION LOGS
-- Weekly AI audit — what changed and why
-- ─────────────────────────────────────────────────────────────
create table public.recalibration_logs (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now(),

  week_number int,
  performance_score int check (performance_score between 1 and 10),
  summary text,

  changes jsonb not null default '[]',
  -- changes structure:
  -- [{
  --   type: "volume" | "intensity" | "nutrition" | "exercise_swap" | "recovery",
  --   description: "Increased bench press sets from 3 to 4",
  --   reason: "Consistently hitting top of rep range with 2 RIR across all sessions"
  -- }]

  updated_plan_snapshot jsonb,  -- snapshot of the updated plan
  next_week_focus text          -- short summary of what to prioritize
);

-- ═══════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY
-- This ensures users can ONLY see and edit their own data
-- ═══════════════════════════════════════════════════════════
alter table public.profiles enable row level security;
alter table public.workout_plans enable row level security;
alter table public.meal_plans enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.daily_checklists enable row level security;
alter table public.progress_logs enable row level security;
alter table public.meal_logs enable row level security;
alter table public.gains_leak_reports enable row level security;
alter table public.recalibration_logs enable row level security;

-- profiles
create policy "Users manage own profile"
  on public.profiles for all using (auth.uid() = id);

-- workout plans
create policy "Users manage own workout plans"
  on public.workout_plans for all using (auth.uid() = user_id);

-- meal plans
create policy "Users manage own meal plans"
  on public.meal_plans for all using (auth.uid() = user_id);

-- sessions
create policy "Users manage own sessions"
  on public.workout_sessions for all using (auth.uid() = user_id);

-- checklists
create policy "Users manage own checklists"
  on public.daily_checklists for all using (auth.uid() = user_id);

-- progress
create policy "Users manage own progress"
  on public.progress_logs for all using (auth.uid() = user_id);

-- meal logs
create policy "Users manage own meal logs"
  on public.meal_logs for all using (auth.uid() = user_id);

-- gains leaks
create policy "Users manage own leak reports"
  on public.gains_leak_reports for all using (auth.uid() = user_id);

-- recalibrations
create policy "Users manage own recalibrations"
  on public.recalibration_logs for all using (auth.uid() = user_id);

-- ═══════════════════════════════════════════════════════════
-- TRIGGER: Auto-create profile row when user signs up
-- ═══════════════════════════════════════════════════════════
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id)
  values (new.id);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ═══════════════════════════════════════════════════════════
-- INDEXES (keeps queries fast as data grows)
-- ═══════════════════════════════════════════════════════════
create index idx_sessions_user_date on public.workout_sessions(user_id, session_date desc);
create index idx_progress_user_date on public.progress_logs(user_id, log_date desc);
create index idx_checklist_user_date on public.daily_checklists(user_id, checklist_date desc);
create index idx_meal_logs_user_date on public.meal_logs(user_id, log_date desc);
create index idx_leaks_user on public.gains_leak_reports(user_id, created_at desc);
create index idx_recal_user on public.recalibration_logs(user_id, created_at desc);
