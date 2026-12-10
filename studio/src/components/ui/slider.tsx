import * as React from 'react';
import { Slider as SliderPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbOnly = false,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  thumbOnly?: boolean;
}) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max],
  );

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        'relative flex w-full items-center select-none data-[disabled]:opacity-50',
        thumbOnly ? 'pointer-events-none touch-pan-y' : 'touch-none',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          'relative h-1.5 w-full grow overflow-hidden rounded-full bg-white/12',
          thumbOnly && 'pointer-events-none',
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute h-full bg-indigo-500"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          data-vaul-no-drag={thumbOnly ? '' : undefined}
          key={index}
          className={cn(
            'block shrink-0 rounded-full border border-indigo-300/60 bg-white shadow-md outline-none transition-[box-shadow,transform] hover:scale-110 focus-visible:ring-[4px] focus-visible:ring-indigo-500/35 disabled:pointer-events-none',
            thumbOnly
              ? "relative size-4 pointer-events-auto touch-none cursor-grab active:cursor-grabbing active:scale-110 before:content-[''] before:absolute before:-inset-3 before:rounded-full"
              : 'size-3.5',
          )}
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
