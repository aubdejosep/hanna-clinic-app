// Theme, text size, fonts (per person) and clinic brand colours (clinic-wide).
// Saved on the server and mirrored in this browser (public/theme-boot.js applies them before first paint).
export const THEMES = [
  { key: 'brand', label: 'Clinic Brand Colors', text: 'Your clinic’s brand colours. Soft and calm.' },
  { key: 'contrast', label: 'High Contrast', text: 'White and light grey with darker text and stronger outlines. Easier to read on bright screens.' },
  { key: 'classic', label: 'Colored Sidebar', text: 'A solid coloured sidebar with white text, a white page and matching buttons.' },
]
export const TEXT_SIZES = [
  { key: 'standard', label: 'Standard' },
  { key: 'large', label: 'Large' },
  { key: 'larger', label: 'Larger' },
]

import { cleanFonts, FONT_PARTS } from '../../lib/fonts.js'
import { brandCssVars, cleanBrandColors, isDarkHex } from '../../lib/brandColors.js'

const BRAND_VAR_KEYS = [
  '--sidebar-bg', '--page', '--surface', '--surface-alt', '--heading', '--navy', '--text',
  '--teal-deep', '--teal-deeper', '--teal', '--teal-tint', '--apricot', '--apricot-tint',
  '--border', '--border-strong', '--focus',
]

// Fonts: data-font-head="heros" etc. on <html>, and data-menu-weight. Without them (the login page, a first
// visit) the CSS default is the system font with a regular menu, the same as DEFAULT_FONTS.
function applyFonts(root, fonts) {
  const f = cleanFonts(fonts)
  for (const p of FONT_PARTS) root.dataset[`font${p.key[0].toUpperCase()}${p.key.slice(1)}`] = f[p.key]
  root.dataset.menuWeight = f.menuWeight
  return f
}

export function applyBrandColors(colors, theme = 'brand', { persist = true } = {}) {
  const root = document.documentElement
  const clean = cleanBrandColors(colors)
  const vars = clean ? brandCssVars(clean) : null
  const sidebarDark = !!(clean && isDarkHex(clean.sidebar))

  if (persist) {
    try {
      if (vars) localStorage.setItem('hpw.brandColors', JSON.stringify({ vars, sidebarDark }))
      else localStorage.removeItem('hpw.brandColors')
    } catch { /* private window */ }
  }

  // Only apply clinic brand overrides on the 'brand' theme (or pass primary into 'classic' sidebar).
  const isBrand = !theme || theme === 'brand'
  for (const k of BRAND_VAR_KEYS) root.style.removeProperty(k)
  delete root.dataset.sidebarDark

  if (vars && isBrand) {
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
    if (sidebarDark) root.dataset.sidebarDark = '1'
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.content = clean.page
  } else if (vars && theme === 'classic') {
    // Classic Colored Sidebar inherits the clinic's primary colour for its sidebar and buttons.
    for (const k of ['--teal-deep', '--teal-deeper', '--teal', '--teal-tint', '--apricot', '--apricot-tint', '--focus']) {
      if (vars[k]) root.style.setProperty(k, vars[k])
    }
  }
}

export function applyDisplay({ theme, textSize, fonts }) {
  const root = document.documentElement
  const f = applyFonts(root, fonts)
  if (theme && theme !== 'brand') root.dataset.theme = theme
  else delete root.dataset.theme
  if (textSize && textSize !== 'standard') root.dataset.text = textSize
  else delete root.dataset.text
  try { localStorage.setItem('hpw.display', JSON.stringify({ theme, textSize, fonts: f })) } catch { /* private window */ }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = theme && theme !== 'brand' ? '#F1F3F6' : (getComputedStyle(root).getPropertyValue('--page').trim() || '#FBF7F0')
}
