-- ============================================================
-- İşletme başına DÜZENLENMİŞ GÖRÜNEN AD (koordinatörün verdiği ad)
-- teacher_state'e yeni kolon ekler; MEVCUT veriler (gruplar, kontroller,
-- ack, adresler, notlar, şifreler) hiç etkilenmez. İşletmenin stabil id'sine
-- bağlıdır: yeni liste yüklense bile korunur.
-- Supabase → SQL Editor'da bu dosyanın tamamını çalıştırın (idempotent).
-- biz_addresses / business_meta.sql deseniyle birebir aynıdır.
-- ============================================================

alter table public.teacher_state
  add column if not exists biz_names jsonb not null default '{}'::jsonb;

-- Düzenlenmiş adları okul geneli birleştir (tüm cihaz + tüm öğretmenlerde görünsün).
-- security definer → teacher_state RLS'ini atlar ama yalnız ad kolonunu açar.
-- İşletme id'leri (teacherId önekli) benzersiz olduğundan anahtar çakışması olmaz;
-- yine de distinct on ile güvenceye alınır.
create or replace function public.get_biz_names()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from (
    select distinct on (e.key) e.key as key, e.value as value
    from public.teacher_state ts,
         lateral jsonb_each(ts.biz_names) as e
  ) d
$$;
grant execute on function public.get_biz_names() to authenticated;
