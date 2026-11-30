-- ============================================================
-- Kullanım oturumları: her uygulama açılışı, süre ve cihaz bilgisi
-- Süper admin "kim, ne zaman, ne kadar, hangi cihazdan" görür.
-- Supabase Dashboard → SQL Editor'da çalıştırın (idempotent)
-- ============================================================

create table if not exists public.user_sessions (
  id           uuid primary key default gen_random_uuid(),
  teacher_id   text references public.teachers(id) on delete cascade,
  name         text,
  device       text,          -- "Android • Chrome • PWA" gibi okunur etiket
  user_agent   text,
  started_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists user_sessions_started_idx on public.user_sessions (started_at desc);
create index if not exists user_sessions_teacher_idx on public.user_sessions (teacher_id);

alter table public.user_sessions enable row level security;

-- Öğretmen kendi oturum kaydını açabilir
drop policy if exists user_sessions_insert on public.user_sessions;
create policy user_sessions_insert on public.user_sessions
  for insert to authenticated
  with check (teacher_id = (auth.jwt() -> 'app_metadata' ->> 'teacher_id'));

-- Öğretmen yalnız kendi oturumunun "son görülme" zamanını güncelleyebilir
drop policy if exists user_sessions_update_own on public.user_sessions;
create policy user_sessions_update_own on public.user_sessions
  for update to authenticated
  using (teacher_id = (auth.jwt() -> 'app_metadata' ->> 'teacher_id'))
  with check (teacher_id = (auth.jwt() -> 'app_metadata' ->> 'teacher_id'));

-- Yalnız admin (süper admin paneli) tüm oturumları okuyabilir
drop policy if exists user_sessions_admin_read on public.user_sessions;
create policy user_sessions_admin_read on public.user_sessions
  for select to authenticated
  using (public.is_admin());
