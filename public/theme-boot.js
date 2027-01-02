// Applies the person's theme, text size, fonts and clinic brand colours before the app draws, so the page
// never flashes the wrong colours. The app saves them here after login (src/lib/theme.js); the server keeps the real copy.
(function () {
  try {
    var root = document.documentElement
    var t = JSON.parse(localStorage.getItem('hpw.display') || '{}')
    if (t.theme && t.theme !== 'brand') root.dataset.theme = t.theme
    if (t.textSize && t.textSize !== 'standard') root.dataset.text = t.textSize
    var f = t.fonts || {}
    ;['head', 'menu', 'text', 'button'].forEach(function (k) {
      if (f[k] === 'inter' || f[k] === 'montserrat' || f[k] === 'system' || f[k] === 'heros') root.dataset['font' + k[0].toUpperCase() + k.slice(1)] = f[k]
    })
    if (f.menuWeight === 'regular' || f.menuWeight === 'semibold' || f.menuWeight === 'bold') root.dataset.menuWeight = f.menuWeight
    if (!t.theme || t.theme === 'brand') {
      var bc = JSON.parse(localStorage.getItem('hpw.brandColors') || 'null')
      if (bc && bc.vars) {
        Object.keys(bc.vars).forEach(function (k) { root.style.setProperty(k, bc.vars[k]) })
        if (bc.sidebarDark) root.dataset.sidebarDark = '1'
      }
    }
  } catch (e) { /* private window: brand colours, standard text */ }
})()
