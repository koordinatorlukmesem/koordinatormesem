import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/store.jsx'
import PageHeader from '../components/PageHeader.jsx'

export default function AllBusinesses() {
  const { allBusinesses, loadAllRoster, teachers, bizNames, allBizNames } = useApp()
  const [q, setQ] = useState('')
  const [teacherFilters, setTeacherFilters] = useState([]) // uygulanan: çoklu koordinatör öğretmen
  const [dalFilters, setDalFilters] = useState([])         // uygulanan: çoklu dal
  const [draftTeachers, setDraftTeachers] = useState([])   // "Filtrele"ye basılana dek taslak
  const [draftDals, setDraftDals] = useState([])
  const [showFilters, setShowFilters] = useState(false)
  const [openTeacher, setOpenTeacher] = useState(false)    // açılır menü açık mı: öğretmen
  const [openDal, setOpenDal] = useState(false)            // açılır menü açık mı: dal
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

  // İşletme adı VEYA öğrenci ad/soyadı ile arama. Eşleşen öğrenci adları
  // satırda gösterilmek üzere birlikte döndürülür.
  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr')
    const out = []
    for (const b of allBusinesses) {
      if (teacherFilters.length && !teacherFilters.includes(b.teacherId)) continue
      if (dalFilters.length && !dalFilters.includes(b.dal)) continue
      if (!needle) { out.push({ b, matched: [] }); continue }
      // hem düzenlenmiş görünen ad hem de orijinal (listeden gelen) ile eşleş
      const edited = allBizNames[b.id] || bizNames[b.id] || ''
      const nameHit = `${b.name} ${edited}`.toLocaleLowerCase('tr').includes(needle)
      const matched = (b.studentNames || []).filter(
        (n) => n.toLocaleLowerCase('tr').includes(needle),
      )
      if (nameHit || matched.length) out.push({ b, matched })
    }
    return out
  }, [allBusinesses, q, teacherFilters, dalFilters, allBizNames, bizNames])

  const activeFilters = teacherFilters.length + dalFilters.length

  // bir değeri çoklu-seçim dizisine ekle/çıkar
  const toggle = (arr, setArr, val) =>
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val])

  // Filtre panelini aç: taslağı uygulanan filtrelerle eşitle
  function openFilterPanel() {
    setDraftTeachers(teacherFilters)
    setDraftDals(dalFilters)
    setShowFilters(true)
  }
  // "Filtrele" butonu: taslak seçimi uygula
  function applyFilters() {
    setTeacherFilters(draftTeachers)
    setDalFilters(draftDals)
    setShowFilters(false)
    setOpenTeacher(false)
    setOpenDal(false)
  }
  function clearFilters() {
    setTeacherFilters([]); setDalFilters([])
    setDraftTeachers([]); setDraftDals([])
  }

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
            placeholder="İşletme veya öğrenci ara..."
            className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
          />
        </div>

        {/* Filtrele (akordiyon) */}
        <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <button
            onClick={() => (showFilters ? setShowFilters(false) : openFilterPanel())}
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
            <div className="space-y-2 border-t border-slate-100 p-3">
              {/* Koordinatör Öğretmen — açılır menü, seçilenin yanında tik */}
              <div className="rounded-lg border border-slate-200">
                <button
                  onClick={() => setOpenTeacher((v) => !v)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-slate-50"
                >
                  <span className="flex-1 text-sm font-semibold text-slate-700">Koordinatör Öğretmen</span>
                  <span className="text-xs text-slate-400">
                    {draftTeachers.length ? `${draftTeachers.length} seçili` : 'Tümü'}
                  </span>
                  <svg className={`h-4 w-4 text-slate-300 transition-transform ${openTeacher ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {openTeacher && (
                  <ul className="max-h-56 overflow-y-auto border-t border-slate-100">
                    {teachers.map((t) => {
                      const on = draftTeachers.includes(t.id)
                      return (
                        <li key={t.id}>
                          <button
                            onClick={() => toggle(draftTeachers, setDraftTeachers, t.id)}
                            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm active:bg-slate-50"
                          >
                            <span className={`flex-1 ${on ? 'font-semibold text-blue-700' : 'text-slate-600'}`}>{t.name}</span>
                            {on && (
                              <svg className="h-4 w-4 shrink-0 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {/* Dal — açılır menü, seçilenin yanında tik */}
              <div className="rounded-lg border border-slate-200">
                <button
                  onClick={() => setOpenDal((v) => !v)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-slate-50"
                >
                  <span className="flex-1 text-sm font-semibold text-slate-700">Dal</span>
                  <span className="text-xs text-slate-400">
                    {draftDals.length ? `${draftDals.length} seçili` : 'Tümü'}
                  </span>
                  <svg className={`h-4 w-4 text-slate-300 transition-transform ${openDal ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {openDal && (
                  <ul className="max-h-56 overflow-y-auto border-t border-slate-100">
                    {dals.map((d) => {
                      const on = draftDals.includes(d)
                      return (
                        <li key={d}>
                          <button
                            onClick={() => toggle(draftDals, setDraftDals, d)}
                            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm active:bg-slate-50"
                          >
                            <span className={`flex-1 ${on ? 'font-semibold text-blue-700' : 'text-slate-600'}`}>{d}</span>
                            {on && (
                              <svg className="h-4 w-4 shrink-0 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <button
                onClick={applyFilters}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white active:bg-blue-700"
              >
                Filtrele
              </button>
              {activeFilters > 0 && (
                <button
                  onClick={clearFilters}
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
            {filtered.map(({ b, matched }) => (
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
                    <p className="truncate text-sm font-semibold text-slate-800">{allBizNames[b.id] || bizNames[b.id] || b.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {b.dal || '—'} • {teacherName[b.teacherId] || 'Bilinmiyor'}
                    </p>
                    {matched.length > 0 && (
                      <p className="truncate text-xs font-medium text-emerald-600">
                        👤 {matched.slice(0, 3).join(', ')}{matched.length > 3 ? ` +${matched.length - 3}` : ''}
                      </p>
                    )}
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
