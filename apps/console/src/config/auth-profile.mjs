export function profileName(profile) {
  const p = profile || {}
  return p.name || p.preferred_username || p.email || ''
}

export function profileGroups(profile) {
  const raw = profile?.groups || profile?.all_groups || ''
  if (Array.isArray(raw)) return raw.filter(Boolean)
  return String(raw).split(',').map((g) => g.trim()).filter(Boolean)
}
