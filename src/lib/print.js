// Yazdırma / PDF üretimi.
// - Masaüstü / Android: window.print() (mevcut @media print düzeni, sorunsuz).
// - iOS (Safari ve özellikle PWA): iOS'un yazdırma motoru PWA'da çalışmaz, bu
//   yüzden işletim sistemine HİÇ bağlı olmadan html2canvas + jsPDF ile gerçek
//   bir PDF üretir ve açarız. Ölçek tam A4 (mm) olduğundan bozulmaz.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isAndroid = () => /Android/i.test(navigator.userAgent)

// Mobil (iOS + Android): tarayıcı yazdırma motoru @page yönünü/kenarlığını
// güvenilir uygulamaz (ör. Android Chrome yatay beceri formunu dikey basar).
// Bu yüzden mobilde jsPDF ile yön garantili gerçek PDF üretiriz.
const isMobile = () => isIOS() || isAndroid()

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

async function downloadPdf(sourceEl, filename) {
  const pdf = await buildPdf(sourceEl)
  if (!pdf) return
  const blob = pdf.output('blob')
  const url = URL.createObjectURL(blob)
  // PDF'i DOSYA ADIYLA indir (adres çubuğunda "blob:" bağlantısı görünmez).
  // iOS bunu İndirilenler'e / Dosyalar'a kaydeder; oradan açıp yazdırabilir.
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'rapor.pdf'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// opts.filename: indirilecek PDF'in adı. (Yön, sayfa sınıfından türetilir.)
export function printSheets(sourceEl, opts = {}) {
  if (!sourceEl) { window.print(); return }
  if (isMobile()) {
    downloadPdf(sourceEl, opts.filename).catch((err) => {
      console.warn('PDF üretimi:', err)
      try { window.print() } catch { /* ignore */ }
    })
  } else {
    window.print() // masaüstü — native yazdırma (yön doğru çalışıyor)
  }
}
