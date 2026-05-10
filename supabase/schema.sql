create table if not exists public.quiz_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  full_name text not null,
  nomination text not null,
  started_at timestamptz,
  finished_at timestamptz,
  time_spent_seconds integer,
  answers jsonb not null,
  creative_answer text not null default '',
  auto_score integer not null default 0,
  auto_max_score integer not null default 0,
  manual_score numeric(5, 2),
  manual_max_score integer not null default 5,
  practice_comment_score integer not null default 0,
  computed_breakdown jsonb not null default '{}'::jsonb,
  status text not null default 'needs_review'
    check (status in ('needs_review', 'reviewed', 'disqualified')),
  teacher_comment text
);

alter table public.quiz_submissions enable row level security;

drop policy if exists "Anyone can submit quiz" on public.quiz_submissions;
create policy "Anyone can submit quiz"
  on public.quiz_submissions
  for insert
  to anon
  with check (true);

drop policy if exists "Authenticated reviewers can read submissions" on public.quiz_submissions;
create policy "Authenticated reviewers can read submissions"
  on public.quiz_submissions
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated reviewers can update submissions" on public.quiz_submissions;
create policy "Authenticated reviewers can update submissions"
  on public.quiz_submissions
  for update
  to authenticated
  using (true)
  with check (true);

create index if not exists quiz_submissions_created_at_idx
  on public.quiz_submissions (created_at desc);

create index if not exists quiz_submissions_status_idx
  on public.quiz_submissions (status);
