// Çapraz platform yazdırma yardımcısı.
// iOS'ta (ana ekrana eklenmiş PWA dahil) window.print() ana pencerede çalışmaz;
// bu yüzden iOS'ta GİZLİ IFRAME üzerinden yazdırırız (print-js ile aynı, iOS'ta
// kanıtlanmış yöntem). Yeni sekme/ikinci buton YOK; ilk dokunuşta panel gelir.
// Masaüstü/Android'de mevcut @media print düzeniyle window.print() korunur.

const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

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

function buildDocHTML(sourceEl) {
  reflectValues(sourceEl)
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>${gatherCSS()}</style>` +
    `</head><body>${sourceEl.innerHTML}</body></html>`
}

// iOS: gizli iframe'e belgeyi yazıp yazdır. Yeni sekme açılmaz.
function iframePrint(sourceEl) {
  const prev = document.getElementById('mesem-print-frame')
  if (prev) prev.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'mesem-print-frame'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(buildDocHTML(sourceEl))
  doc.close()

  const win = iframe.contentWindow
  let printed = false
  const go = () => {
    if (printed) return
    printed = true
    try { win.focus(); win.print() } catch { /* ignore */ }
  }
  iframe.onload = () => setTimeout(go, 250)
  // onload bazı iOS sürümlerinde tetiklenmeyebilir → yedek
  setTimeout(go, 700)

  const cleanup = () => setTimeout(() => iframe.remove(), 500)
  try { win.addEventListener('afterprint', cleanup) } catch { /* ignore */ }
  setTimeout(() => { const f = document.getElementById('mesem-print-frame'); if (f) f.remove() }, 120000)
}

export function printSheets(sourceEl) {
  if (!sourceEl) { window.print(); return }
  if (isIOS()) iframePrint(sourceEl)
  else window.print() // masaüstü / Android
}
