// Yazdırma / PDF üretimi.
// - Masaüstü / Android: window.print() (mevcut @media print düzeni, sorunsuz).
// - iOS (Safari ve özellikle PWA): iOS'un yazdırma motoru PWA'da çalışmaz, bu
//   yüzden işletim sistemine HİÇ bağlı olmadan html2canvas + jsPDF ile gerçek
//   bir PDF üretir ve açarız. Ölçek tam A4 (mm) olduğundan bozulmaz.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isAndroid = () => /Android/i.test(navigator.userAgent)

// Mobilde tarayıcı yazdırma motoru @page yönünü güvenilir uygulamaz (ör. Android
// Chrome yatay beceri formunu dikey basar); bu yüzden jsPDF ile gerçek PDF üretiriz.
// iOS'ta PDF paylaş ekranına verilir, Android'de dosya olarak iner.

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

async function downloadPdf(sourceEl, filename) {
  const pdf = await buildPdf(sourceEl)
  if (!pdf) return
  downloadBlob(pdf.output('blob'), filename)
}

// iOS: PDF'i doğrudan PAYLAŞ ekranına ver (Dosyalara Kaydet / Yazdır / Mail…).
// Blob bağlantısı görünmez; paylaşım başarısızsa dosya olarak iner.
async function sharePdf(sourceEl, filename) {
  const pdf = await buildPdf(sourceEl)
  if (!pdf) return
  const blob = pdf.output('blob')
  const file = new File([blob], filename || 'rapor.pdf', { type: 'application/pdf' })
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: file.name })
      return
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return // kullanıcı paylaşımı kapattı
    // diğer hatalar → aşağıda dosya olarak indir
  }
  downloadBlob(blob, file.name)
}

// opts.filename: PDF'in adı. (Yön, sayfa sınıfından türetilir.)
export function printSheets(sourceEl, opts = {}) {
  if (!sourceEl) { window.print(); return }
  if (isIOS()) {
    sharePdf(sourceEl, opts.filename).catch((err) => {
      console.warn('PDF paylaşımı:', err)
      try { window.print() } catch { /* ignore */ }
    })
  } else if (isAndroid()) {
    downloadPdf(sourceEl, opts.filename).catch((err) => {
      console.warn('PDF üretimi:', err)
      try { window.print() } catch { /* ignore */ }
    })
  } else {
    window.print() // masaüstü — native yazdırma (yön doğru çalışıyor)
  }
}
