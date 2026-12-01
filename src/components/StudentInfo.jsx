// İşletme detayında tek öğrenci kartı + yardımcılar.
// Hem BusinessDetail (kendi işletmesi, düzenlenebilir) hem BusinessView
// (okul geneli, salt okunur) tarafından kullanılır.

// numarayı normalize et: rakamları al, başında 0 yoksa ekle
export function fmtPhone(p) {
  const d = String(p || '').replace(/\D/g, '')
  if (!d) return ''
  return d.startsWith('0') ? d : '0' + d
}

// "Okul : 4.5, İşletme :0" -> { okul: 4.5, isletme: 0, critical }
export function parseAbsence(text) {
  const m = String(text || '').match(/Okul\s*:\s*([\d.,]+).*İşletme\s*:\s*([\d.,]+)/i)
  if (!m) return { okul: null, isletme: null, critical: false }
  const okul = parseFloat(m[1].replace(',', '.'))
  const isletme = parseFloat(m[2].replace(',', '.'))
  return { okul, isletme, critical: okul >= 5.5 || isletme >= 25 }
}

export default function StudentInfo({ s }) {
  const ab = parseAbsence(s.devamsizlik)
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold text-slate-800">{s.name}</p>
        {s.tel && (
          <a
            href={`tel:${fmtPhone(s.tel)}`}
            className="flex shrink-0 items-center gap-1 rounded-full bg-green-600 px-2.5 py-1 text-xs font-semibold text-white active:bg-green-700"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h2.3a1 1 0 01.95.68l1 3a1 1 0 01-.27 1.05l-1.4 1.4a14 14 0 006 6l1.4-1.4a1 1 0 011.05-.27l3 1a1 1 0 01.68.95V19a2 2 0 01-2 2A16 16 0 013 5z" />
            </svg>
            {fmtPhone(s.tel)}
          </a>
        )}
      </div>
      <p className="mt-0.5 text-xs text-slate-600">
        Şube: {s.sube || '—'} | No: {s.no || '—'}
      </p>
      <p className="text-xs text-slate-600">Devamsızlık: {s.devamsizlik || '—'}</p>
      {ab.critical && (
        <p className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-extrabold tracking-wide text-red-600">
          KRİTİK!
        </p>
      )}
    </div>
  )
}
