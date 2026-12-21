export function cn(...inputs: (string | boolean | undefined | null)[]): string {
  return inputs.filter(Boolean).join(' ')
}

export function getInitials(name?: string | null, fallback = 'U'): string {
  if (!name || !name.trim()) return fallback
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return fallback
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseUtcDate(utcString: string): Date {
  if (!utcString) return new Date()
  const cleanStr = utcString.endsWith('Z') || utcString.includes('+') ? utcString : `${utcString}Z`
  const parsed = new Date(cleanStr)
  return isNaN(parsed.getTime()) ? new Date(utcString) : parsed
}

export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0
  const [hStr, mStr] = timeStr.split(':')
  const h = parseInt(hStr, 10) || 0
  const m = parseInt(mStr, 10) || 0
  return h * 60 + m
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, minutes))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function formatAppointmentStatus(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'Confirmed'
    case 'arrived':
      return 'Arrived'
    case 'in_consultation':
      return 'In Consultation'
    case 'completed':
      return 'Completed'
    case 'cancelled_by_customer':
      return 'Cancelled (Patient)'
    case 'cancelled_by_admin':
      return 'Cancelled (Clinic)'
    case 'no_show':
      return 'No Show'
    default:
      return status
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
  }
}
