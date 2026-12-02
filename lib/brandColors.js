// Clinic-wide UI area colour customisation (Account ▸ Settings ▸ Clinic Colors, owners and admins).
// Shared between the server (validation on PUT /api/settings/colors) and the browser (live preview,
// derived shades and WCAG contrast checks).

export const DEFAULT_BRAND_COLORS = {
  sidebar: '#FFFFFF',
  primary: '#0E7C78',
  page: '#FBF7F0',
  surface: '#FFFFFF',
  heading: '#132A6E',
  text: '#3E4A6B',
  accent: '#F2A65A',
}

export const BRAND_AREAS = [
  { key: 'sidebar', label: 'Sidebar / Menu', hint: 'Left menu and mobile top bar. Dark colours switch menu text to white automatically.' },
  { key: 'primary', label: 'Buttons & Highlights', hint: 'Primary buttons, active links, tabs and focus outlines.' },
  { key: 'page', label: 'Page Background', hint: 'Main background behind all cards.' },
  { key: 'surface', label: 'Cards & Panels', hint: 'Card surfaces, modals and form inputs.' },
  { key: 'heading', label: 'Headings & Names', hint: 'Page titles, card titles, client names and numbers.' },
  { key: 'text', label: 'Body Text', hint: 'Paragraphs, table rows and secondary labels.' },
  { key: 'accent', label: 'Accent & Badges', hint: 'Warm badges, alerts and highlight accents.' },
]

export const BRAND_PRESETS = [
  {
    key: 'classic-cream',
    label: 'Warm Cream & Teal',
    colors: { ...DEFAULT_BRAND_COLORS },
  },
  {
    key: 'teal-sidebar',
    label: 'Deep Teal Sidebar',
    colors: { sidebar: '#0E7C78', primary: '#0E7C78', page: '#F7FAFA', surface: '#FFFFFF', heading: '#0F2A33', text: '#33464C', accent: '#F2A65A' },
  },
  {
    key: 'clinical-navy',
    label: 'Clinical Navy & Sky',
    colors: { sidebar: '#16325C', primary: '#0284C7', page: '#F4F7FA', surface: '#FFFFFF', heading: '#102A43', text: '#334E68', accent: '#F59E0B' },
  },
  {
    key: 'sage-wellness',
    label: 'Sage Wellness',
    colors: { sidebar: '#1F4D3D', primary: '#2E7D5B', page: '#F4F7F4', surface: '#FFFFFF', heading: '#16352A', text: '#3B5249', accent: '#D97742' },
  },
  {
    key: 'berry-cream',
    label: 'Warm Berry & Cream',
    colors: { sidebar: '#5B2347', primary: '#9D2B5B', page: '#FAF6F8', surface: '#FFFFFF', heading: '#3B152E', text: '#5A3A4F', accent: '#E09F3E' },
  },
  {
    key: 'modern-slate',
    label: 'Modern Slate',
    colors: { sidebar: '#1F2937', primary: '#4F46E5', page: '#F3F4F6', surface: '#FFFFFF', heading: '#111827', text: '#374151', accent: '#F59E0B' },
  },
]

const HEX_RE = /^#[0-9A-F]{6}$/i

export function normalizeHex(v) {
  if (typeof v !== 'string') return null
  const s = v.trim().toUpperCase()
  const withHash = s.startsWith('#') ? s : `#${s}`
  return HEX_RE.test(withHash) ? withHash : null
}

// Returns a clean complete palette object, or null if input is empty/null.
export function cleanBrandColors(raw) {
  if (!raw || typeof raw !== 'object') return null
  const out = { ...DEFAULT_BRAND_COLORS }
  let any = false
  for (const a of BRAND_AREAS) {
    if (raw[a.key] !== undefined && raw[a.key] !== null && raw[a.key] !== '') {
      const hex = normalizeHex(raw[a.key])
      if (!hex) return null
      out[a.key] = hex
      any = true
    }
  }
  return any ? out : null
}

export function hexToRgb(hex) {
  const h = normalizeHex(hex) || '#000000'
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
}

function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase()
  return `#${c(r)}${c(g)}${c(b)}`
}

function mix(hexA, hexB, weightB) {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  return rgbToHex(
    a[0] + (b[0] - a[0]) * weightB,
    a[1] + (b[1] - a[1]) * weightB,
    a[2] + (b[2] - a[2]) * weightB,
  )
}

export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function isDarkHex(hex) {
  return relativeLuminance(hex) < 0.35
}

export function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg)
  const l2 = relativeLuminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

export function contrastWarnings(colors) {
  if (!colors) return []
  const c = { ...DEFAULT_BRAND_COLORS, ...colors }
  const out = []
  if (contrastRatio(c.text, c.surface) < 4.5) out.push('Body Text may be hard to read on Cards & Panels.')
  if (contrastRatio(c.heading, c.surface) < 4.5) out.push('Headings & Names may be hard to read on Cards & Panels.')
  if (contrastRatio('#FFFFFF', c.primary) < 4.0) out.push('White button labels may be hard to read on Buttons & Highlights — try a slightly darker shade.')
  if (isDarkHex(c.sidebar) && contrastRatio('#FFFFFF', c.sidebar) < 4.5) out.push('Sidebar colour is mid-tone; a slightly darker or lighter shade will make menu labels clearer.')
  return out
}

// Compute the CSS custom properties to apply to :root for a custom brand palette.
export function brandCssVars(colors) {
  const c = cleanBrandColors(colors)
  if (!c) return null
  const [hr, hg, hb] = hexToRgb(c.heading)
  const [pr, pg, pb] = hexToRgb(c.primary)
  return {
    '--sidebar-bg': c.sidebar,
    '--page': c.page,
    '--surface': c.surface,
    '--surface-alt': mix(c.page, c.heading, 0.05),
    '--heading': c.heading,
    '--navy': c.heading,
    '--text': c.text,
    '--teal-deep': c.primary,
    '--teal-deeper': mix(c.primary, '#000000', 0.18),
    '--teal': mix(c.primary, '#FFFFFF', 0.14),
    '--teal-tint': mix(c.primary, '#FFFFFF', 0.87),
    '--apricot': c.accent,
    '--apricot-tint': mix(c.accent, '#FFFFFF', 0.86),
    '--border': `rgba(${hr}, ${hg}, ${hb}, .09)`,
    '--border-strong': `rgba(${hr}, ${hg}, ${hb}, .18)`,
    '--focus': `0 0 0 3px rgba(${pr}, ${pg}, ${pb}, .30)`,
  }
}
