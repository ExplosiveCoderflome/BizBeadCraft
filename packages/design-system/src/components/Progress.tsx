import * as ProgressPrimitive from '@radix-ui/react-progress'

export function Progress({ value = 0, label }: { value?: number; label?: string }) {
  return (
    <div className="ds-field" aria-label={label}>
      <ProgressPrimitive.Root className="ds-progress" value={value}>
        <ProgressPrimitive.Indicator
          className="ds-progress-indicator"
          style={{ transform: `translateX(-${100 - value}%)` }}
        />
      </ProgressPrimitive.Root>
    </div>
  )
}
