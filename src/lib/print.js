// Çapraz platform yazdırma yardımcısı.
// - Masaüstü/Android: window.print() (mevcut @media print düzeni).
// - iOS Safari (sekme): gizli IFRAME ile yerinde yazdırma — yeni sekme yok.
// - iOS PWA (ana ekrana ekli): iOS, standalone PWA'da hiç yazdıramaz; bu yüzden
//   içeriği Safari sekmesine açarız (tek "PDF/Yazdır" + "Kapat" butonuyla).

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isStandalone = () => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
  } catch { return window.navigator.standalone === true }
}

// input/textarea/select değerlerini öznitelik olarak yansıt: innerHTML
// kopyalanınca kullanıcının girdiği tarih/açıklama vb. korunsun.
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

// Tüm (aynı kökenli) stil kurallarını metin olarak topla → belge dış CSS
// yüklemesini beklemeden hazır olur.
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

// Yazdırma sayfasının üstündeki buton çubuğu (yalnız PWA → Safari sekmesinde).
const TOOLBAR = `
<div class="print-bar">
  <button type="button" onclick="window.print()">📄 PDF / Yazdır</button>
  <button type="button" onclick="window.close()">✕ Kapat</button>
</div>
<style>
  .print-bar{position:sticky;top:0;z-index:999;display:flex;gap:8px;justify-content:center;padding:10px;background:#1e293b}
  .print-bar button{flex:1;max-width:220px;border:0;border-radius:10px;padding:14px;font-size:16px;font-weight:700;color:#fff}
  .print-bar button:first-child{background:#2563eb}
  .print-bar button:last-child{background:#475569}
  @media print{.print-bar{display:none!important}}
</style>`

function buildDocHTML(sourceEl, landscape, withToolbar) {
  reflectValues(sourceEl)
  // iOS Safari adlandırılmış @page ve "size" desteğini zayıf uygular; yönü ve
  // sıfır kenar boşluğunu açık, üst düzey @page ile dayatıyoruz. margin:0 →
  // tarayıcının URL/tarih alt bilgisi basılmaz.
  const orient = landscape ? 'landscape' : 'portrait'
  const override = `<style>
    @page{size:A4 ${orient};margin:0}
    html,body{margin:0;padding:0;background:#fff}
    .sheet-outer{width:auto!important;height:auto!important;margin:0!important;box-shadow:none!important;overflow:visible!important}
    .sheet-inner{transform:none!important;display:block!important}
  </style>`
  const bar = withToolbar ? TOOLBAR : ''
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>${gatherCSS()}</style>${override}` +
    `</head><body>${bar}${sourceEl.innerHTML}</body></html>`
}

// iOS Safari: gizli iframe'e belgeyi yazıp yazdır. Yeni sekme açılmaz.
function iframePrint(sourceEl, landscape) {
  const prev = document.getElementById('mesem-print-frame')
  if (prev) prev.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'mesem-print-frame'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(buildDocHTML(sourceEl, landscape, false))
  doc.close()

  const win = iframe.contentWindow
  let printed = false
  const go = () => {
    if (printed) return
    printed = true
    try { win.focus(); win.print() } catch { /* ignore */ }
  }
  iframe.onload = () => setTimeout(go, 250)
  setTimeout(go, 700) // onload tetiklenmezse yedek

  const cleanup = () => setTimeout(() => iframe.remove(), 500)
  try { win.addEventListener('afterprint', cleanup) } catch { /* ignore */ }
  setTimeout(() => { const f = document.getElementById('mesem-print-frame'); if (f) f.remove() }, 120000)
}

// iOS PWA: Safari sekmesine aç (PWA içinde yazdırılamaz).
function safariTabPrint(sourceEl, landscape) {
  const w = window.open('', '_blank')
  if (!w) { iframePrint(sourceEl, landscape); return } // popup engellendi → yine de dene
  w.document.open()
  w.document.write(buildDocHTML(sourceEl, landscape, true))
  w.document.close()
  try { w.focus() } catch { /* ignore */ }
}

// opts.landscape: A4 yatay mı (beceri formu) yoksa dikey mi (fesih formları)
export function printSheets(sourceEl, opts = {}) {
  if (!sourceEl) { window.print(); return }
  const landscape = !!opts.landscape
  if (!isIOS()) { window.print(); return }          // masaüstü / Android
  if (isStandalone()) safariTabPrint(sourceEl, landscape) // iOS PWA
  else iframePrint(sourceEl, landscape)             // iOS Safari sekmesi
}
