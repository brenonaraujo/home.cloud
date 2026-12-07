import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/authStore'
import {
  BoltIcon,
  ChartIcon,
  CloudStorageIcon,
  CubeIcon,
  DrawIcon,
  GamepadIcon,
  SettingsIcon,
  WorkflowIcon
} from '../components/icons/Icons.js'

const ICONS = {
  draw: DrawIcon,
  chart: ChartIcon,
  workflow: WorkflowIcon,
  cloudstorage: CloudStorageIcon,
  settings: SettingsIcon,
  cube: CubeIcon,
  bolt: BoltIcon,
  gamepad: GamepadIcon
}

const WRAP = {
  blue: 'bg-info-500/15',
  green: 'bg-success-500/15',
  cyan: 'bg-category-cyan/15',
  orange: 'bg-warning-500/15',
  purple: 'bg-category-purple/15',
  red: 'bg-danger-500/15'
}

const TINT = {
  blue: 'text-info-300',
  green: 'text-success-300',
  cyan: 'text-category-cyan-fg',
  orange: 'text-warning-300',
  purple: 'text-category-purple-fg',
  red: 'text-danger-300'
}

export function sessionIdentityLabel(displayName, email) {
  const name = String(displayName || '').trim()
  if (name) return name
  return String(email || '').trim()
}

export function useConsoleUi() {
  const { locale } = useI18n()
  const auth = useAuthStore()

  const label = (obj) => obj?.[locale.value] || obj?.en || ''

  const host = (url) => {
    try {
      return new URL(url).host
    } catch {
      return url || ''
    }
  }

  const iconOf = (key) => ICONS[key] || CubeIcon
  const iconWrap = (color) => WRAP[color] || WRAP.blue
  const iconColor = (color) => TINT[color] || TINT.blue

  const sessionLabel = computed(() => sessionIdentityLabel(auth.displayName, auth.email))

  const initials = computed(() => {
    const name = sessionLabel.value || '?'
    const parts = String(name).trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
    return String(name).slice(0, 2).toUpperCase()
  })

  return { label, host, iconOf, iconWrap, iconColor, initials, sessionLabel }
}
