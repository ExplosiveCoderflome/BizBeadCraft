import type { InputHTMLAttributes } from 'react'
import { cn } from '../lib/cn'

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string
  help?: string
  error?: string
}

export function Input({ className, id, label, help, error, ...props }: InputProps) {
  const inputId = id ?? `input-${label?.replace(/\s+/g, '-').toLowerCase() ?? 'field'}`
  return (
    <label className="ds-field" htmlFor={inputId}>
      {label ? <span className="ds-label">{label}</span> : null}
      <input
        aria-invalid={Boolean(error)}
        className={cn('ds-input', className)}
        id={inputId}
        {...props}
      />
      {error ? (
        <span className="ds-error">{error}</span>
      ) : help ? (
        <span className="ds-help">{help}</span>
      ) : null}
    </label>
  )
}
