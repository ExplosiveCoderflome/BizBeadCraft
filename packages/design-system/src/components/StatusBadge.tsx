import type { ReactNode } from 'react'

export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'neutral'
  children: ReactNode
}) {
  return (
    <span className="ds-status" data-tone={tone}>
      {children}
    </span>
  )
}
