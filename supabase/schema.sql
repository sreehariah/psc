-- ============================================================
--  Kerala PSC SI Prep — Supabase schema
--  Run this in Supabase Studio → SQL Editor (once).
-- ============================================================

-- ---------- Topics ----------
create table if not exists public.topics (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  -- official syllabus weight (0..1): how much this topic "should" matter.
  syllabus_weight numeric not null default 0.5,
  created_at  timestamptz not null default now()
);

-- ---------- Questions ----------
create table if not exists public.questions (
  id          bigint generated always as identity primary key,
  topic_id    bigint not null references public.topics(id) on delete cascade,
  question    text not null,
  options     jsonb not null,          -- array of strings
  answer      smallint not null,       -- index into options (0-based)
  explanation text,
  difficulty  smallint not null default 2,  -- 1 easy .. 3 hard
  year        int,                     -- exam year if known (real PYQs)
  source      text default 'practice', -- 'practice' | 'pyq' | 'mock'
  lang        text not null default 'en', -- 'en' | 'ml' (bilingual bank)
  created_at  timestamptz not null default now()
);
create index if not exists questions_topic_idx on public.questions(topic_id);
create index if not exists questions_year_idx  on public.questions(year);

-- ---------- Per-user profile / schedule ----------
create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  display_name     text,
  exam_date        date,
  daily_minutes    int default 60,
  reminder_times   text[] default array['07:00','19:00'], -- local HH:MM
  timezone         text default 'Asia/Kolkata',
  created_at       timestamptz not null default now()
);

-- ---------- Attempts (every answered question) ----------
create table if not exists public.attempts (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  question_id bigint not null references public.questions(id) on delete cascade,
  correct     boolean not null,
  ms_taken    int,
  -- spaced repetition bookkeeping:
  answered_at timestamptz not null default now()
);
create index if not exists attempts_user_idx on public.attempts(user_id);
create index if not exists attempts_user_q_idx on public.attempts(user_id, question_id);

-- ---------- Spaced-repetition review state (one row per user+question) ----------
create table if not exists public.review_state (
  user_id       uuid not null references auth.users(id) on delete cascade,
  question_id   bigint not null references public.questions(id) on delete cascade,
  ease          numeric not null default 2.5,
  interval_days numeric not null default 0,
  reps          int not null default 0,
  due_at        timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists review_due_idx on public.review_state(user_id, due_at);

-- ---------- Web Push subscriptions ----------
create table if not exists public.push_subscriptions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

-- ============================================================
--  Row Level Security
-- ============================================================
alter table public.topics            enable row level security;
alter table public.questions         enable row level security;
alter table public.profiles          enable row level security;
alter table public.attempts          enable row level security;
alter table public.review_state      enable row level security;
alter table public.push_subscriptions enable row level security;

-- topics & questions: readable by any signed-in user
drop policy if exists "read topics" on public.topics;
create policy "read topics" on public.topics for select to authenticated using (true);
drop policy if exists "read questions" on public.questions;
create policy "read questions" on public.questions for select to authenticated using (true);

-- profiles: a user sees/edits only their own
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- attempts: own rows
drop policy if exists "own attempts" on public.attempts;
create policy "own attempts" on public.attempts for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- review_state: own rows
drop policy if exists "own review" on public.review_state;
create policy "own review" on public.review_state for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- push subs: own rows
drop policy if exists "own push" on public.push_subscriptions;
create policy "own push" on public.push_subscriptions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
--  Auto-create a profile row when a user signs up
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
--  Prediction view: topic score = how important to study next
--    higher = more likely-to-appear AND weaker for this user
-- ============================================================
create or replace view public.topic_prediction as
with q as (
  select t.id as topic_id, t.name, t.syllabus_weight,
         count(qu.id)                             as n_questions,
         count(qu.id) filter (where qu.source='pyq') as n_pyq,
         -- recency: most recent year a PYQ appeared (null -> 0 boost)
         max(qu.year)                             as last_year
  from public.topics t
  left join public.questions qu on qu.topic_id = t.id
  group by t.id, t.name, t.syllabus_weight
)
select
  q.topic_id, q.name, q.syllabus_weight, q.n_questions, q.n_pyq, q.last_year,
  -- frequency component (normalised by log)
  ln(1 + q.n_pyq)                                   as freq_component,
  -- recency component: closer to current year -> higher (0..1)
  case when q.last_year is null then 0
       else greatest(0, 1 - (extract(year from now())::int - q.last_year) / 10.0) end as recency_component
from q;

-- ============================================================
--  RPC: personalised topic ranking for the calling user
-- ============================================================
create or replace function public.my_topic_ranking()
returns table(topic_id bigint, name text, score numeric, mastery numeric,
              n_questions bigint, n_pyq bigint)
language sql security definer set search_path = public as $$
  with mastery as (
    select qu.topic_id,
           avg(case when a.correct then 1.0 else 0.0 end) as acc,
           count(*) as n
    from public.attempts a
    join public.questions qu on qu.id = a.question_id
    where a.user_id = auth.uid()
    group by qu.topic_id
  )
  select p.topic_id, p.name,
         -- weighted scoring formula (tunable)
         round((
           0.9 * p.freq_component
         + 1.2 * p.recency_component
         + 1.5 * p.syllabus_weight
         - 1.3 * coalesce(m.acc, 0.0)       -- weak topics float up
         + 0.4 * (case when m.n is null then 1 else 0 end) -- never-studied boost
         )::numeric, 3) as score,
         round(coalesce(m.acc, 0.0)::numeric, 3) as mastery,
         p.n_questions, p.n_pyq
  from public.topic_prediction p
  left join mastery m on m.topic_id = p.topic_id
  order by score desc;
$$;
