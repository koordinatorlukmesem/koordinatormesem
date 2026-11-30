// Yazdırma / PDF üretimi.
// - Masaüstü / Android: window.print() (mevcut @media print düzeni, sorunsuz).
// - iOS (Safari ve özellikle PWA): iOS'un yazdırma motoru PWA'da çalışmaz, bu
//   yüzden işletim sistemine HİÇ bağlı olmadan html2canvas + jsPDF ile gerçek
//   bir PDF üretir ve açarız. Ölçek tam A4 (mm) olduğundan bozulmaz.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isAndroid = () => /Android/i.test(navigator.userAgent)

// iOS'ta tarayıcı yazdırma motoru (özellikle PWA'da) çalışmaz; bu yüzden iOS'ta
// jsPDF ile gerçek PDF üretip PAYLAŞ ekranına veririz. Android Chrome yatay
// yönü native önizlemede uygulamadığından, yatay form (beceri) Android'de jsPDF
// ile üretilip önizleme olarak açılır. Diğerleri + masaüstü native yazdırma.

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

// Tüm (aynı kökenli) stil kurallarını metin olarak topla (iframe için).
function gatherCSS() {
  let css = ''
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules
      if (!rules) continue
      for (const r of Array.from(rules)) css += r.cssText + '\n'
    } catch { /* cross-origin: atla */ }
  }
  return css
}

// iOS (HIZLI): gizli iframe'e belgeyi yazıp DOĞRUDAN yazdır. html2canvas yok →
// anında açılır. Yön ve margin:0 açıkça dayatılır (beceri yatay, alt bilgi yok).
function iframePrint(sourceEl, landscape) {
  reflectValues(sourceEl)
  const orient = landscape ? 'landscape' : 'portrait'
  const prev = document.getElementById('mesem-print-frame')
  if (prev) prev.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'mesem-print-frame'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<style>${gatherCSS()}</style>` +
    `<style>@page{size:A4 ${orient};margin:0}html,body{margin:0;padding:0;background:#fff}` +
    `.sheet-outer{width:auto!important;height:auto!important;margin:0!important;box-shadow:none!important;overflow:visible!important}` +
    `.sheet-inner{transform:none!important;display:block!important}</style>` +
    `</head><body>${sourceEl.innerHTML}</body></html>`,
  )
  doc.close()

  const win = iframe.contentWindow
  let printed = false
  const go = () => { if (printed) return; printed = true; try { win.focus(); win.print() } catch { /* ignore */ } }
  iframe.onload = () => setTimeout(go, 150)
  setTimeout(go, 500) // onload tetiklenmezse yedek
  const cleanup = () => setTimeout(() => iframe.remove(), 800)
  try { win.addEventListener('afterprint', cleanup) } catch { /* ignore */ }
  setTimeout(() => { const f = document.getElementById('mesem-print-frame'); if (f) f.remove() }, 120000)
}

// Bir A4 sayfa öğesini (klon, tam boyut) görüntüye çevir
async function sheetToCanvas(el, html2canvas) {
  // Klonu ekranda görünmeyen, tam boyutlu bir kapta oluştur: üst öğelerdeki
  // önizleme ölçeği (transform) yakalamayı bozmasın.
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1;background:#fff;'
  const clone = el.cloneNode(true)
  clone.style.transform = 'none'
  holder.appendChild(clone)
  document.body.appendChild(holder)
  try {
    return await html2canvas(clone, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true,
      windowWidth: clone.scrollWidth, windowHeight: clone.scrollHeight,
    })
  } finally {
    holder.remove()
  }
}

// Formlardan A4 PDF üret (iOS). Her sayfa kendi yönünde (beceri yatay, fesih dikey).
async function buildPdf(sourceEl) {
  reflectValues(sourceEl)
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'), import('html2canvas'),
  ])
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
    pdf.addImage(img, 'JPEG', 0, 0, pw, ph)
  }
  return pdf
}

// PDF'i dosya adıyla indir (Android / yedek). Adres çubuğunda blob görünmez.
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

// Android (yatay form): PDF'i önizleme olarak aç → kullanıcı görür, oradan
// indirir/yazdırır. Yeni sekme açılamazsa dosya olarak iner.
async function openPdf(sourceEl, filename) {
  const pdf = await buildPdf(sourceEl)
  if (!pdf) return
  const blob = pdf.output('blob')
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (!w) downloadBlob(blob, filename)
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// opts.filename / opts.landscape
export function printSheets(sourceEl, opts = {}) {
  if (!sourceEl) { window.print(); return }
  if (isIOS()) {
    // HIZLI: gizli iframe ile doğrudan yazdır (html2canvas beklemesi yok).
    iframePrint(sourceEl, !!opts.landscape)
    return
  }

  // Android'de yatay form (beceri): native önizleme yatay yapılamadığından
  // jsPDF ile üret ve önizleme olarak aç.
  if (isAndroid() && opts.landscape) {
    openPdf(sourceEl, opts.filename).catch((err) => {
      console.warn('PDF üretimi:', err)
      try { window.print() } catch { /* ignore */ }
    })
    return
  }

  // Android (dikey formlar) + masaüstü: native yazdırma + önizleme.
  // Önizlemenin yön VARSAYILANINI belirleyen ADSIZ @page'i geçici olarak
  // enjekte et; aksi halde Android Chrome adlandırılmış @page beceri'yi yön
  // varsayılanı için dikkate almaz ve beceri formu dikey önizlenir.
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
