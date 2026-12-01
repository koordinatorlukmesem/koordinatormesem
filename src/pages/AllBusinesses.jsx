import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/store.jsx'
import PageHeader from '../components/PageHeader.jsx'

export default function AllBusinesses() {
  const { allBusinesses, loadAllRoster, teachers } = useApp()
  const [q, setQ] = useState('')
  const [teacherFilter, setTeacherFilter] = useState('')
  const [dalFilter, setDalFilter] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [loading, setLoading] = useState(allBusinesses.length === 0)

  // Sayfa açılınca okul geneli listeyi yükle (RLS tüm okumaya izin verir)
  useEffect(() => {
    let on = true
    setLoading(true)
    loadAllRoster().finally(() => { if (on) setLoading(false) })
    return () => { on = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const teacherName = useMemo(() => {
    const m = {}
    for (const t of teachers) m[t.id] = t.name
    return m
  }, [teachers])

  // Filtre için benzersiz dal listesi
  const dals = useMemo(() => {
    const set = new Set()
    for (const b of allBusinesses) if (b.dal) set.add(b.dal)
    return [...set].sort((a, b) => a.localeCompare(b, 'tr'))
  }, [allBusinesses])

  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr')
    return allBusinesses.filter((b) => {
      if (teacherFilter && b.teacherId !== teacherFilter) return false
      if (dalFilter && b.dal !== dalFilter) return false
      if (needle && !b.name.toLocaleLowerCase('tr').includes(needle)) return false
      return true
    })
  }, [allBusinesses, q, teacherFilter, dalFilter])

  const activeFilters = (teacherFilter ? 1 : 0) + (dalFilter ? 1 : 0)

  return (
    <div>
      <PageHeader title="Tüm İşletmeler" />

      <div className="px-4 py-4">
        {/* İşletme ara */}
        <div className="relative mb-3">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="M21 21l-3.5-3.5" />
          </svg>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="İşletme ara..."
            className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
          />
        </div>

        {/* Filtrele (akordiyon) */}
        <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-slate-50"
          >
            <svg className="h-5 w-5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h18M6 12h12M10 19h4" />
            </svg>
            <span className="flex-1 text-sm font-semibold text-slate-700">Filtrele</span>
            {activeFilters > 0 && (
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700">
                {activeFilters}
              </span>
            )}
            <svg
              className={`h-5 w-5 text-slate-300 transition-transform ${showFilters ? 'rotate-90' : ''}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>

          {showFilters && (
            <div className="space-y-3 border-t border-slate-100 p-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Koordinatör Öğretmen</label>
                <select
                  value={teacherFilter}
                  onChange={(e) => setTeacherFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">Tümü</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Dal</label>
                <select
                  value={dalFilter}
                  onChange={(e) => setDalFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">Tümü</option>
                  {dals.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              {activeFilters > 0 && (
                <button
                  onClick={() => { setTeacherFilter(''); setDalFilter('') }}
                  className="w-full rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-500 active:bg-slate-50"
                >
                  Filtreleri Temizle
                </button>
              )}
            </div>
          )}
        </div>

        <h2 className="mb-2 px-1 text-sm font-semibold text-slate-500">
          İşletmeler ({filtered.length})
        </h2>

        {loading ? (
          <div className="rounded-xl bg-white p-6 text-center text-sm text-slate-400">Yükleniyor…</div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((b) => (
              <li key={b.id}>
                <Link
                  to={`/liste/${b.id}`}
                  className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm active:bg-slate-50"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21V9l9-6 9 6v12M3 21h18M9 21v-6h6v6" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{b.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {b.dal || '—'} • {teacherName[b.teacherId] || 'Bilinmiyor'}
                    </p>
                  </div>
                  <svg className="h-5 w-5 shrink-0 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="rounded-xl bg-white p-6 text-center text-sm text-slate-400">
                Sonuç bulunamadı.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
