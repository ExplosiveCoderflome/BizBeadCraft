import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../lib/cn'

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  children: ReactNode
}

export function IconButton({ className, label, children, ...props }: IconButtonProps) {
  return (
    <button aria-label={label} className={cn('ds-icon-button', className)} title={label} {...props}>
      {children}
    </button>
  )
}
