import type { ApiError } from '@shared/api'

export const todayIso = (): string => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const formatDate = (iso: string | null): string => (iso ? iso.split('-').reverse().join('/') : '—')

export function describeError(e: ApiError): string {
  if (e.name === 'ValidationError' && Array.isArray(e.details)) {
    return (e.details as { message: string }[]).map((d) => d.message).join(' · ')
  }
  return e.message
}
