-- ============================================================
-- İşletme başına koordinatör notu + düzenlenmiş adres (öğretmene özel)
-- teacher_state'e yeni kolonlar ekler; MEVCUT veriler (gruplar, kontroller,
-- ack, şifreler) hiç etkilenmez. Supabase → SQL Editor'da çalıştırın (idempotent)
-- ============================================================

alter table public.teacher_state
  add column if not exists biz_addresses jsonb not null default '{}'::jsonb;

alter table public.teacher_state
  add column if not exists biz_notes jsonb not null default '{}'::jsonb;
