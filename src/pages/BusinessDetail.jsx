import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useApp } from '../lib/store.jsx'
import PageHeader from '../components/PageHeader.jsx'
import StudentInfo, { fmtPhone } from '../components/StudentInfo.jsx'

export default function BusinessDetail() {
  const { id } = useParams()
  const { getBusiness, bizAddresses, bizNotes, bizNames, setBusinessAddress, setBusinessNote, setBusinessName } = useApp()
  const business = getBusiness(id)
  const [studentId, setStudentId] = useState('')
  const [showAll, setShowAll] = useState(false)

  const editedAddress = bizAddresses[id] || ''
  const editedName = bizNames[id] || ''
  const note = bizNotes[id] || ''
  const [editingAddr, setEditingAddr] = useState(false)
  const [addrInput, setAddrInput] = useState('')
  const [editingNote, setEditingNote] = useState(false)
  const [noteInput, setNoteInput] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [nameInput, setNameInput] = useState('')

  if (!business) {
    return (
      <div>
        <PageHeader title="İşletme" />
        <p className="p-6 text-center text-slate-500">İşletme bulunamadı.</p>
      </div>
    )
  }

  const selected = business.students.find((s) => s.id === studentId)
  const dal = selected?.dal || business.dal
  const usta = selected?.usta || business.usta
  // Harita: düzenlenmiş adres varsa ona göre, yoksa veriden gelen adrese göre
  const mapsQuery = encodeURIComponent(editedAddress || business.address || business.name)

  return (
    <div>
      <PageHeader title={editedName || business.name} />

      <div className="space-y-4 p-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          {/* İşletme adı (görünen ad düzenlenebilir) */}
          <div className="mb-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-400">İşletme Adı</p>
              <button
                onClick={() => { setNameInput(editedName); setEditingName((v) => !v) }}
                className="shrink-0 rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 active:bg-blue-50"
              >
                {editingName ? 'Vazgeç' : 'İsmi Düzelt'}
              </button>
            </div>

            {!editingName && (
              <>
                <p className="text-base font-bold text-slate-800">{editedName || business.name}</p>
                {editedName && (
                  <p className="mt-0.5 text-xs text-slate-400">
                    Eski İsim (listeden gelen): <span className="font-medium text-slate-500">{business.name}</span>
                  </p>
                )}
              </>
            )}

            {editingName && (
              <div className="mt-2">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={business.name}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Eski İsim (listeden gelen): <span className="font-medium text-slate-500">{business.name}</span>
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { setBusinessName(id, ''); setNameInput(''); setEditingName(false) }}
                    className="rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-500 active:bg-slate-50"
                  >
                    Sıfırla
                  </button>
                  <button
                    onClick={() => { setBusinessName(id, nameInput); setEditingName(false) }}
                    className="rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white active:bg-blue-700"
                  >
                    Kaydet
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Usta Öğretici */}
          <div className="mb-3 rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2">
            <span className="text-sm font-semibold text-amber-800">Usta Öğretici: </span>
            <span className="text-sm text-amber-900">{usta || '—'}</span>
          </div>

          {/* Dal */}
          <div className="mb-4 rounded-lg border-l-4 border-blue-400 bg-blue-50 px-3 py-2">
            <span className="text-sm font-semibold text-blue-800">Dal: </span>
            <span className="text-sm text-blue-900">{dal || '—'}</span>
          </div>

          {/* Çalışan Öğrenciler */}
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-700">
              Çalışan Öğrenciler ({business.students.length})
            </p>
            <button
              onClick={() => setShowAll((v) => !v)}
              className="rounded-lg border border-blue-200 px-2 py-1 text-xs font-semibold text-blue-700 active:bg-blue-50"
            >
              {showAll ? 'GİZLE' : 'TÜMÜ'}
            </button>
          </div>

          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500"
          >
            <option value="">Öğrenci Seçin...</option>
            {business.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.dal})
              </option>
            ))}
          </select>

          {showAll && (
            <ul className="mt-3 space-y-2">
              {business.students.map((s) => (
                <li key={s.id} className="rounded-lg bg-slate-50 px-3 py-2">
                  <StudentInfo s={s} />
                </li>
              ))}
            </ul>
          )}

          {selected && !showAll && (
            <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
              <StudentInfo s={selected} />
            </div>
          )}
        </div>

        {/* Koordinatör Notu */}
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <span>📝</span> Koordinatör Notu
            </p>
            <button
              onClick={() => { setNoteInput(note); setEditingNote((v) => !v) }}
              className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-700 active:bg-amber-50"
            >
              {editingNote ? 'Vazgeç' : note ? 'Düzenle' : 'Not Ekle'}
            </button>
          </div>

          {editingNote ? (
            <div>
              <textarea
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                rows={3}
                placeholder="Bu işletmeyle ilgili kendinize not…"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-amber-500"
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  onClick={() => { setBusinessNote(id, ''); setNoteInput(''); setEditingNote(false) }}
                  className="rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-500 active:bg-slate-50"
                >
                  Notu Sil
                </button>
                <button
                  onClick={() => { setBusinessNote(id, noteInput); setEditingNote(false) }}
                  className="rounded-lg bg-amber-500 py-2 text-sm font-semibold text-white active:bg-amber-600"
                >
                  Kaydet
                </button>
              </div>
            </div>
          ) : note ? (
            <p className="whitespace-pre-wrap rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{note}</p>
          ) : (
            <p className="text-sm text-slate-400">Henüz not eklenmedi.</p>
          )}
        </div>

        {/* Adres */}
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-400">{editedAddress ? 'Eski Adres' : 'Adres'}</p>
            <button
              onClick={() => { setAddrInput(editedAddress); setEditingAddr((v) => !v) }}
              className="rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 active:bg-blue-50"
            >
              {editingAddr ? 'Vazgeç' : 'Adresi Düzelt'}
            </button>
          </div>
          <p className="text-sm text-slate-700">{business.address || '—'}</p>

          {editedAddress && !editingAddr && (
            <div className="mt-2">
              <p className="text-xs font-medium text-blue-500">Düzenlenmiş Adres</p>
              <p className="text-sm font-semibold text-slate-800">{editedAddress}</p>
            </div>
          )}

          {editingAddr && (
            <div className="mt-2">
              <textarea
                value={addrInput}
                onChange={(e) => setAddrInput(e.target.value)}
                rows={2}
                placeholder="Doğru/güncel adresi yazın…"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  onClick={() => { setBusinessAddress(id, ''); setAddrInput(''); setEditingAddr(false) }}
                  className="rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-500 active:bg-slate-50"
                >
                  Sıfırla
                </button>
                <button
                  onClick={() => { setBusinessAddress(id, addrInput); setEditingAddr(false) }}
                  className="rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white active:bg-blue-700"
                >
                  Kaydet
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-3">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white active:bg-blue-700"
            >
              📍 Yol Tarifi
            </a>
            <a
              href={business.phone ? `tel:${fmtPhone(business.phone)}` : undefined}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white ${
                business.phone ? 'bg-green-600 active:bg-green-700' : 'bg-slate-300'
              }`}
            >
              📞 İşletmeyi Ara
            </a>
          </div>
        </div>

        {/* Konum / harita */}
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
          <div className="flex items-center justify-between px-4 py-2">
            <p className="text-xs font-medium text-slate-400">Konum</p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-blue-600"
            >
              Haritalar'da aç ↗
            </a>
          </div>
          <iframe
            title="harita"
            className="h-56 w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            src={`https://www.google.com/maps?q=${mapsQuery}&output=embed`}
          />
        </div>
      </div>
    </div>
  )
}
