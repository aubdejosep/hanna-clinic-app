// GET /api/me -> the logged-in staff member, plus clinic logo, inbox sound, brand colours and clinic name
import { json } from '../../lib/http.js'
import { cleanBrandColors } from '../../lib/brandColors.js'

export async function onRequestGet({ env, data }) {
  const [{ results }, clinic] = await Promise.all([
    env.DB.prepare("SELECT key, value FROM app_settings WHERE key IN ('logo_version', 'inbox_sound_version', 'brand_colors')").all().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT name FROM clinic_profile WHERE id = 1').first().catch(() => null),
  ])
  const map = Object.fromEntries(results.map((r) => [r.key, r.value]))
  let brandColors = null
  if (map.brand_colors) {
    try { brandColors = cleanBrandColors(JSON.parse(map.brand_colors)) } catch { brandColors = null }
  }
  return json({
    staff: data.staff,
    logoVersion: map.logo_version || null,
    inboxSoundVersion: map.inbox_sound_version || null,
    brandColors,
    clinicName: clinic?.name || null,
  })
}
