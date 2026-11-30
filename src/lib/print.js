// Çapraz platform yazdırma yardımcısı.
// iOS'ta (özellikle ana ekrana eklenmiş PWA'da) window.print() çalışmaz; bu yüzden
// iOS'ta içeriği yeni bir sekmeye tam HTML olarak yazıp oradan yazdırırız.
// Masaüstü/Android'de mevcut ve çalışan window.print() yöntemi korunur.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// input/textarea/select/contenteditable değerlerini öznitelik olarak yansıt:
// innerHTML kopyalanınca kullanıcının girdiği tarih/açıklama vb. korunsun.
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

// Yeni sekmedeki belgeye gömülen araç çubuğu (yazdırmada görünmez).
// iOS'ta otomatik yazdırma güvenilmez; kullanıcı butona basınca iOS'un kendi
// "PDF olarak kaydet / Yazdır" paneli açılır. "Kapat" ile sekmeden çıkılır.
const TOOLBAR = `
<div class="print-bar no-print">
  <button type="button" onclick="window.print()">📄 PDF / Yazdır</button>
  <button type="button" onclick="window.close(); setTimeout(function(){location.replace('about:blank')},150)">✕ Kapat</button>
</div>
<style>
  .print-bar{position:sticky;top:0;z-index:999;display:flex;gap:8px;justify-content:center;
    padding:10px;background:#1e293b}
  .print-bar button{flex:1;max-width:220px;border:0;border-radius:10px;padding:12px;
    font-size:15px;font-weight:700;color:#fff}
  .print-bar button:first-child{background:#2563eb}
  .print-bar button:last-child{background:#475569}
  @media print{.print-bar{display:none!important}}
</style>`

// Tüm (aynı kökenli) stil kurallarını metin olarak topla. Böylece yeni belge
// dış CSS yüklemesini BEKLEMEDEN senkron render olur; print() dokunuşla aynı
// anda çağrılınca iOS paneli ilk seferde açılır.
function gatherCSS() {
  let css = ''
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules
      if (!rules) continue
      for (const r of Array.from(rules)) css += r.cssText + '\n'
    } catch { /* cross-origin sayfa: atla */ }
  }
  return css
}

function buildDocHTML(sourceEl, withToolbar) {
  reflectValues(sourceEl)
  const bar = withToolbar ? TOOLBAR : ''
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>${gatherCSS()}</style>` +
    `</head><body>${bar}${sourceEl.innerHTML}</body></html>`
}

// Yedek: popup engellendiyse gizli iframe ile yazdır
function iframePrint(sourceEl) {
  const html = buildDocHTML(sourceEl, false)
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
  document.body.appendChild(iframe)
  const doc = iframe.contentWindow.document
  doc.open(); doc.write(html); doc.close()
  const go = () => {
    try { iframe.contentWindow.focus(); iframe.contentWindow.print() } catch { /* ignore */ }
    setTimeout(() => iframe.remove(), 1500)
  }
  iframe.onload = () => setTimeout(go, 400)
  setTimeout(go, 1200) // onload tetiklenmezse yedek
}

export function printSheets(sourceEl) {
  if (!sourceEl) { window.print(); return }

  if (!isIOS()) {
    // Masaüstü / Android: mevcut @media print düzeniyle ana dokümanı yazdır
    window.print()
    return
  }

  // iOS: yeni sekmeyi aç, CSS gömülü belgeyi senkron yaz ve AYNI dokunuş
  // bağlamında print() çağır → PDF/Yazdır paneli ilk dokunuşta gelir.
  // Toolbar yedek olarak kalır (panel kapanınca yeniden yazdır / sekmeyi kapat).
  const w = window.open('', '_blank')
  if (!w) { iframePrint(sourceEl); return } // popup engellendiyse iframe'e düş
  w.document.open(); w.document.write(buildDocHTML(sourceEl, true)); w.document.close()
  try { w.focus(); w.print() } catch { /* ignore */ }
}
