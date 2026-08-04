import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

export type SelectOption = { value: string; label: string }
export type SelectProps = {
  label?: string
  value: string
  onValueChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  className?: string
  disabled?: boolean
  icon?: ReactNode
}

export function Select({
  label,
  value,
  onValueChange,
  options,
  placeholder,
  className,
  disabled,
  icon,
}: SelectProps) {
  return (
    <div className={cn('ds-field', className)}>
      {label ? <span className="ds-label">{label}</span> : null}
      <SelectPrimitive.Root disabled={disabled} value={value} onValueChange={onValueChange}>
        <SelectPrimitive.Trigger aria-label={label} className="ds-select-trigger">
          {icon}
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown size={16} />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content className="ds-select-content" position="popper">
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item
                  className="ds-select-item"
                  key={option.value}
                  value={option.value}
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <Check size={14} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </div>
  )
}
