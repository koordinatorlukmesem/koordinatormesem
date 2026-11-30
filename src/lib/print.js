// Yazdırma / PDF üretimi.
// - Masaüstü + Android (dikey formlar): window.print() (native önizleme).
// - Android beceri (yatay): native yön yapamadığından jsPDF ile üretip önizleme.
// - iOS (Safari + PWA): iOS yazdırma motoru yönü/kenar boşluğunu/ölçeği bozar ve
//   alt bilgiyi (URL/tarih) kaldırtmaz; bu yüzden jsPDF ile TAM A4, yönü doğru,
//   alt bilgisiz gerçek PDF üretir ve paylaşırız. Hız için kütüphaneler önden
//   yüklenir ve üretim sırasında gösterge çıkar.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isAndroid = () => /Android/i.test(navigator.userAgent)

// Kütüphaneleri (jspdf + html2canvas) önden yükle → ilk yazdırma hızlı olsun.
let _libs = null
function loadLibs() {
  if (!_libs) {
    _libs = Promise.all([import('jspdf'), import('html2canvas')])
      .then(([jspdf, h2c]) => ({ jsPDF: jspdf.default, html2canvas: h2c.default }))
  }
  return _libs
}
export function preloadPdf() {
  if (isIOS() || isAndroid()) loadLibs().catch(() => { _libs = null })
}

// input/textarea/select değerlerini öznitelik olarak yansıt → klonlanınca
// kullanıcının girdiği tarih/açıklama vb. korunur.
function reflectValues(root) {
  root.querySelectorAll('input').forEach((i) => {
    if (i.type === 'checkbox' || i.type === 'radio') {
      if (i.checked) i.setAttribute('checked', '')
      else i.removeAttribute('checked')
    } else {
      i.setAttribute('value', i.value ?? '')
    }
  })
  root.querySelectorAll('textarea').forEach((t) => { t.textContent = t.value })
  root.querySelectorAll('select').forEach((s) => {
    Array.from(s.options).forEach((o) => {
      if (o.selected) o.setAttribute('selected', '')
      else o.removeAttribute('selected')
    })
  })
}

// Bir A4 sayfa öğesini (klon, tam boyut) görüntüye çevir.
async function sheetToCanvas(el, html2canvas) {
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1;background:#fff;'
  const clone = el.cloneNode(true)
  clone.style.transform = 'none'
  holder.appendChild(clone)
  document.body.appendChild(holder)
  try {
    return await html2canvas(clone, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false,
      windowWidth: clone.scrollWidth, windowHeight: clone.scrollHeight,
    })
  } finally {
    holder.remove()
  }
}

// Formlardan TAM A4 PDF üret. Her sayfa kendi yönünde (beceri yatay, fesih dikey).
// Görüntü sayfaya oranını koruyarak sığdırılır (taşma/kesilme olmaz).
async function buildPdf(sourceEl) {
  reflectValues(sourceEl)
  const { jsPDF, html2canvas } = await loadLibs()
  const sheets = Array.from(sourceEl.querySelectorAll('.a4-sheet, .fesih-sheet, .isyeri-sheet'))
  if (!sheets.length) return null

  let pdf = null
  for (const el of sheets) {
    const landscape = el.classList.contains('a4-sheet')
    const orient = landscape ? 'landscape' : 'portrait'
    const pw = landscape ? 297 : 210
    const ph = landscape ? 210 : 297
    const canvas = await sheetToCanvas(el, html2canvas)
    const img = canvas.toDataURL('image/jpeg', 0.92)
    if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'mm', format: 'a4' })
    else pdf.addPage('a4', orient)
    // Oranı koru: görüntüyü sayfaya ortalayarak sığdır (taşma yok).
    const ratio = Math.min(pw / canvas.width, ph / canvas.height)
    const w = canvas.width * ratio
    const h = canvas.height * ratio
    pdf.addImage(img, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h)
  }
  return pdf
}

// PDF'i dosya adıyla indir (yedek). Adres çubuğunda blob görünmez.
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'rapor.pdf'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// Android (yatay form): PDF'i önizleme olarak aç.
async function openPdf(sourceEl, filename) {
  const pdf = await buildPdf(sourceEl)
  if (!pdf) return
  const blob = pdf.output('blob')
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (!w) downloadBlob(blob, filename)
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// Üretim göstergesi
function showSpinner() {
  if (document.getElementById('mesem-pdf-spinner')) return
  const d = document.createElement('div')
  d.id = 'mesem-pdf-spinner'
  d.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.55);color:#fff;font:600 16px system-ui,sans-serif'
  d.textContent = 'PDF hazırlanıyor…'
  document.body.appendChild(d)
}
function hideSpinner() { const d = document.getElementById('mesem-pdf-spinner'); if (d) d.remove() }

// iOS: gerçek PDF üret, paylaş ekranına ver (Dosyalara Kaydet / Yazdır / gönder).
// Safari ve PWA'da çalışır; yön doğru, alt bilgi yok, içerik sığar.
async function iosPdf(sourceEl, filename) {
  showSpinner()
  try {
    const pdf = await buildPdf(sourceEl)
    if (!pdf) return
    const blob = pdf.output('blob')
    const file = new File([blob], filename || 'rapor.pdf', { type: 'application/pdf' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: file.name }); return }
      catch (err) { if (err && err.name === 'AbortError') return }
    }
    downloadBlob(blob, file.name)
  } finally {
    hideSpinner()
  }
}

// opts.filename / opts.landscape
export function printSheets(sourceEl, opts = {}) {
  if (!sourceEl) { window.print(); return }

  if (isIOS()) {
    iosPdf(sourceEl, opts.filename).catch((err) => {
      hideSpinner()
      console.warn('PDF üretimi:', err)
      try { window.print() } catch { /* ignore */ }
    })
    return
  }

  // Android'de yatay form (beceri): native yön yapılamadığından jsPDF önizleme.
  if (isAndroid() && opts.landscape) {
    showSpinner()
    openPdf(sourceEl, opts.filename)
      .catch((err) => { console.warn('PDF üretimi:', err); try { window.print() } catch { /* ignore */ } })
      .finally(hideSpinner)
    return
  }

  // Android (dikey formlar) + masaüstü: native yazdırma + önizleme.
  // Yön varsayılanını belirleyen ADSIZ @page'i geçici enjekte et.
  const orient = opts.landscape ? 'landscape' : 'portrait'
  const prev = document.getElementById('mesem-print-orient')
  if (prev) prev.remove()
  const style = document.createElement('style')
  style.id = 'mesem-print-orient'
  style.textContent = `@media print{@page{size:A4 ${orient};margin:0}}`
  document.head.appendChild(style)
  const cleanup = () => { const s = document.getElementById('mesem-print-orient'); if (s) s.remove() }
  window.addEventListener('afterprint', cleanup, { once: true })
  setTimeout(cleanup, 60000)
  window.print()
}
