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

function buildDocHTML(sourceEl) {
  reflectValues(sourceEl)
  // Stilleri kopyala. <link> href'ini MUTLAK yap: yeni sekmede (about:blank)
  // göreli/kök yollar çözülmeyebilir; n.href zaten tam URL verir.
  const head = Array.from(
    document.querySelectorAll('style, link[rel="stylesheet"]'),
  ).map((n) => (n.tagName === 'LINK' ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML))
    .join('\n')
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">${head}` +
    `</head><body>${sourceEl.innerHTML}</body></html>`
}

// Yedek: gizli iframe ile yazdır
function iframePrint(html) {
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

  // iOS: yeni sekmede tam HTML aç ve yazdır (PWA print kısıtını aşar)
  const html = buildDocHTML(sourceEl)
  const w = window.open('', '_blank')
  if (!w) { iframePrint(html); return } // popup engellendiyse iframe'e düş
  w.document.open(); w.document.write(html); w.document.close()
  const go = () => { try { w.focus(); w.print() } catch { /* ignore */ } }
  w.onload = () => setTimeout(go, 400)
  setTimeout(go, 900) // onload geç kalırsa yedek
}
