import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../lib/store.jsx'
import PageHeader from '../components/PageHeader.jsx'
import SwipeRow from '../components/SwipeRow.jsx'

function fmtDate(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  return d.toLocaleString('tr-TR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function FolderIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
    </svg>
  )
}

export default function GroupDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const {
    groups,
    businesses,
    bizNames,
    ungroupedBusinesses,
    addBusinessToGroup,
    removeBusinessFromGroup,
    createSubgroup,
    renameSubgroup,
    deleteSubgroup,
    moveBusinessToSubgroup,
    controls,
    toggleControl,
  } = useApp()
  const group = groups.find((g) => g.id === id)

  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  const [folderName, setFolderName] = useState('')
  const [openFolders, setOpenFolders] = useState({})
  const [moving, setMoving] = useState(null) // taşınacak işletme id'si

  const inGroup = useMemo(() => {
    const selectedIds = new Set(group?.businessIds || [])
    return businesses.filter((b) => selectedIds.has(b.id))
  }, [businesses, group])

  const subgroups = group?.subgroups || []
  const hasFolders = subgroups.length > 0

  const bizById = useMemo(() => {
    const m = new Map()
    for (const b of inGroup) m.set(b.id, b)
    return m
  }, [inGroup])

  const folderedIds = useMemo(
    () => new Set(subgroups.flatMap((s) => s.businessIds)),
    [subgroups],
  )
  const rootBusinesses = inGroup.filter((b) => !folderedIds.has(b.id))
  const folderBiz = (s) => s.businessIds.map((bid) => bizById.get(bid)).filter(Boolean)

  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr')
    if (!needle) return ungroupedBusinesses
    return ungroupedBusinesses.filter((b) =>
      `${b.name} ${bizNames[b.id] || ''}`.toLocaleLowerCase('tr').includes(needle),
    )
  }, [ungroupedBusinesses, q, bizNames])

  const movingCurrentSub = moving
    ? subgroups.find((s) => s.businessIds.includes(moving))?.id || null
    : null

  if (!group) {
    return (
      <div>
        <PageHeader title="Grup" to="/gruplar" />
        <p className="p-6 text-center text-slate-500">Grup bulunamadı.</p>
      </div>
    )
  }

  function addFolder(e) {
    e.preventDefault()
    const n = folderName.trim()
    if (!n) return
    createSubgroup(group.id, n)
    setFolderName('')
  }

  // tek işletme satırı (kök + klasör içi ortak)
  function BizRow({ b }) {
    const checkedAt = controls[b.id]
    const actions = [
      {
        label: 'Çıkar',
        className: 'bg-red-600',
        onClick: () => removeBusinessFromGroup(group.id, b.id),
      },
    ]
    if (hasFolders) {
      actions.unshift({
        label: 'Taşı',
        className: 'bg-blue-600',
        onClick: () => setMoving(b.id),
      })
    }
    return (
      <SwipeRow actionWidth={hasFolders ? 160 : 96} actions={actions}>
        <div className="bg-white p-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate(`/isletme/${b.id}`)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-sm font-semibold text-slate-800">{bizNames[b.id] || b.name}</p>
              <p className="truncate text-xs text-slate-500">
                {b.dal} • {b.students.length} öğrenci
              </p>
            </button>
            <button
              onClick={() => toggleControl(b.id)}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                checkedAt
                  ? 'border-green-300 bg-green-500/15 text-green-700'
                  : 'border-red-300 bg-red-500/15 text-red-600'
              }`}
            >
              Kontrol Edildi
            </button>
          </div>
          {checkedAt && (
            <p className="mt-1 text-right text-[11px] text-green-600">
              {fmtDate(checkedAt)}
            </p>
          )}
        </div>
      </SwipeRow>
    )
  }

  return (
    <div>
      <PageHeader title={group.name} to="/gruplar" />

      <div className="p-4">
        {!adding ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-500">
                Gruptaki İşletmeler ({inGroup.length})
              </h2>
              <button
                onClick={() => setAdding(true)}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white active:bg-blue-800"
              >
                + İşletme Ekle
              </button>
            </div>

            {/* ---- Klasörler (grup içi alt-gruplar) ---- */}
            {subgroups.length > 0 && (
              <ul className="mb-3 space-y-2">
                {subgroups.map((s) => {
                  const list = folderBiz(s)
                  const isOpen = !!openFolders[s.id]
                  return (
                    <li key={s.id}>
                      <SwipeRow
                        actions={[
                          {
                            label: 'Değiştir',
                            className: 'bg-amber-500',
                            onClick: () => {
                              const n = window.prompt('Klasör adı', s.name)
                              if (n && n.trim()) renameSubgroup(group.id, s.id, n)
                            },
                          },
                          {
                            label: 'Sil',
                            className: 'bg-red-600',
                            onClick: () => {
                              if (
                                window.confirm(
                                  `"${s.name}" klasörü silinsin mi? İçindeki işletmeler gruptan çıkmaz, klasörsüze döner.`,
                                )
                              )
                                deleteSubgroup(group.id, s.id)
                            },
                          },
                        ]}
                      >
                        <div className="bg-white">
                          <button
                            onClick={() => setOpenFolders((o) => ({ ...o, [s.id]: !o[s.id] }))}
                            className="flex w-full items-center gap-3 p-3 text-left active:bg-slate-50"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                              <FolderIcon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-800">{s.name}</p>
                              <p className="text-xs text-slate-500">{list.length} işletme</p>
                            </div>
                            <svg
                              className={`h-5 w-5 shrink-0 text-slate-300 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                            </svg>
                          </button>
                        </div>
                      </SwipeRow>
                      {isOpen && (
                        <div className="mt-2 space-y-2 border-l-2 border-amber-200 pl-3">
                          {list.length === 0 ? (
                            <p className="py-2 text-center text-xs text-slate-400">
                              Bu klasör boş. Bir işletmeyi sola kaydırıp "Taşı" ile ekleyin.
                            </p>
                          ) : (
                            list.map((b) => <BizRow key={b.id} b={b} />)
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {/* ---- Klasör oluştur (isteyen açar) ---- */}
            <form onSubmit={addFolder} className="mb-4 flex gap-2">
              <input
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Yeni klasör adı (örn. A Bölgesi)"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-white active:bg-amber-600"
              >
                + Klasör
              </button>
            </form>

            {/* ---- İşletmeler (klasörsüz / grup kökü) ---- */}
            {inGroup.length === 0 ? (
              <div className="rounded-xl bg-white p-8 text-center text-sm text-slate-400">
                Bu grupta henüz işletme yok.
              </div>
            ) : (
              <>
                {hasFolders && (
                  <h3 className="mb-2 px-1 text-xs font-semibold text-slate-400">Klasörsüz</h3>
                )}
                {rootBusinesses.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-400">
                    Tüm işletmeler klasörlere ayrılmış.
                  </p>
                ) : (
                  <>
                    <p className="mb-2 px-1 text-xs text-slate-400">
                      İpucu: {hasFolders ? 'taşımak veya çıkarmak' : 'çıkarmak'} için satırı sola kaydırın.
                    </p>
                    <ul className="space-y-2">
                      {rootBusinesses.map((b) => (
                        <li key={b.id}>
                          <BizRow b={b} />
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-500">
                İşletme ekle ({ungroupedBusinesses.length} eklenebilir)
              </h2>
              <button
                onClick={() => {
                  setAdding(false)
                  setQ('')
                }}
                className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white active:bg-green-700"
              >
                Bitti
              </button>
            </div>

            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="İşletme ara..."
              className="mb-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
            />

            {filtered.length === 0 ? (
              <div className="rounded-xl bg-white p-8 text-center text-sm text-slate-400">
                Eklenebilecek (gruba dahil olmayan) işletme yok.
              </div>
            ) : (
              <ul className="space-y-2">
                {filtered.map((b) => (
                  <li key={b.id}>
                    <button
                      onClick={() => addBusinessToGroup(group.id, b.id)}
                      className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left shadow-sm active:bg-blue-50"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                        +
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-800">{bizNames[b.id] || b.name}</span>
                        <span className="block truncate text-xs text-slate-500">{b.dal}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {/* ---- Taşı modalı (klasöre/köke taşı) ---- */}
      {moving && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-black/50"
          onClick={() => setMoving(null)}
        >
          <div
            className="w-full rounded-t-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-1 text-center text-base font-bold text-slate-800">İşletmeyi Taşı</h3>
            <p className="mb-3 truncate text-center text-xs text-slate-500">
              {bizNames[moving] || bizById.get(moving)?.name || ''}
            </p>
            <ul className="space-y-2">
              <li>
                <button
                  disabled={movingCurrentSub === null}
                  onClick={() => {
                    moveBusinessToSubgroup(group.id, moving, null)
                    setMoving(null)
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${
                    movingCurrentSub === null
                      ? 'border-slate-200 bg-slate-50 text-slate-400'
                      : 'border-slate-200 bg-white text-slate-800 active:bg-blue-50'
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    —
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-semibold">Klasörsüz (grup kökü)</span>
                  {movingCurrentSub === null && <span className="shrink-0 text-xs">şu an burada</span>}
                </button>
              </li>
              {subgroups.map((s) => {
                const here = movingCurrentSub === s.id
                return (
                  <li key={s.id}>
                    <button
                      disabled={here}
                      onClick={() => {
                        moveBusinessToSubgroup(group.id, moving, s.id)
                        setMoving(null)
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${
                        here
                          ? 'border-amber-200 bg-amber-50 text-slate-400'
                          : 'border-slate-200 bg-white text-slate-800 active:bg-blue-50'
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                        <FolderIcon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.name}</span>
                      {here && <span className="shrink-0 text-xs">şu an burada</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <button
              onClick={() => setMoving(null)}
              className="mt-4 w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 active:bg-slate-50"
            >
              İptal
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
