import * as SliderPrimitive from '@radix-ui/react-slider'
import { cn } from '../lib/cn'

export type SliderProps = SliderPrimitive.SliderProps & { label?: string; valueLabel?: string }

export function Slider({ className, label, valueLabel, ...props }: SliderProps) {
  return (
    <div className={cn('ds-field', className)}>
      {label ? (
        <span className="ds-label">
          {label}
          {valueLabel ? `：${valueLabel}` : ''}
        </span>
      ) : null}
      <SliderPrimitive.Root className="ds-slider-root" {...props}>
        <SliderPrimitive.Track className="ds-slider-track">
          <SliderPrimitive.Range className="ds-slider-range" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb aria-label={label ?? '滑块'} className="ds-slider-thumb" />
      </SliderPrimitive.Root>
    </div>
  )
}
