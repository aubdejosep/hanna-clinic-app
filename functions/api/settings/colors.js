// Clinic-wide UI area colours (Settings ▸ Clinic Colors). Owners and admins only.
// PUT    /api/settings/colors  (JSON: { sidebar, primary, page, surface, heading, text, accent })
// DELETE /api/settings/colors  -> resets to the built-in default palette
import { json, fail, canManage, audit } from '../../../lib/http.js'
import { cleanBrandColors } from '../../../lib/brandColors.js'

const KEY = 'brand_colors'

export async function onRequestPut({ request, env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Only an owner or admin can change the clinic colours.')
  const body = await request.json().catch(() => null)
  const colors = cleanBrandColors(body)
  if (!colors) return fail(400, 'Please pick valid hex colours (for example #0E7C78).')
  const now = new Date().toISOString()
  await env.DB.prepare(`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (key) DO UPDATE SET value = ?2, updated_at = ?3, updated_by = ?4`)
    .bind(KEY, JSON.stringify(colors), now, data.staff.name).run()
  await audit(env, data.staff.email, 'brand_colors', 'settings', null, colors)
  return json({ brandColors: colors })
}

export async function onRequestDelete({ env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Only an owner or admin can change the clinic colours.')
  await env.DB.prepare(`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, NULL, ?2, ?3)
    ON CONFLICT (key) DO UPDATE SET value = NULL, updated_at = ?2, updated_by = ?3`)
    .bind(KEY, new Date().toISOString(), data.staff.name).run()
  await audit(env, data.staff.email, 'brand_colors_reset', 'settings', null)
  return json({ brandColors: null })
}
