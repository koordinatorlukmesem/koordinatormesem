-- ============================================================
-- Okul geneli işletme listesi (Profil → Son Yüklenen Liste)
-- Giriş yapmış HER öğretmen TÜM işletme + öğrencileri OKUYABİLİR.
-- Yazma yetkisi değişmez (yalnız admin/service yazar; *_admin politikaları durur).
-- Ek olarak: öğretmenlerin DÜZENLEDİĞİ adresleri okul geneli paylaşan güvenli
-- bir RPC. Kişisel NOTLAR (biz_notes) ASLA paylaşılmaz.
-- Supabase → SQL Editor'da bu dosyanın tamamını çalıştırın (idempotent).
-- ============================================================

-- İşletmeler: eski "yalnız kendi" okuma politikasını kaldır, herkese (authenticated) aç
drop policy if exists businesses_read_own on public.businesses;
drop policy if exists businesses_read_all on public.businesses;
create policy businesses_read_all on public.businesses
  for select to authenticated using (true);

-- Öğrenciler: eski "yalnız kendi" okuma politikasını kaldır, herkese (authenticated) aç
drop policy if exists students_read_own on public.students;
drop policy if exists students_read_all on public.students;
create policy students_read_all on public.students
  for select to authenticated using (true);

-- NOT: terminated (fesih) politikası DEĞİŞMEZ — yalnız kendi fesihleri görünür.

-- Düzenlenmiş adresleri okul geneli birleştir (NOTLAR hariç).
-- security definer → teacher_state RLS'ini atlar ama yalnız adres kolonunu açar.
-- İşletme id'leri (teacherId önekli) benzersiz olduğundan anahtar çakışması olmaz;
-- yine de distinct on ile güvenceye alınır.
create or replace function public.get_biz_addresses()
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
         lateral jsonb_each(ts.biz_addresses) as e
  ) d
$$;
grant execute on function public.get_biz_addresses() to authenticated;
