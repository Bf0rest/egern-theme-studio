import * as React from 'react';
import { cn } from '../../lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-9 w-full min-w-0 rounded-md border border-white/12 bg-zinc-950/50 px-3 py-1 text-sm text-zinc-100 shadow-sm outline-none transition-[color,box-shadow,border-color] placeholder:text-zinc-500 selection:bg-indigo-500/40 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-indigo-500/60 focus-visible:ring-[3px] focus-visible:ring-indigo-500/25',
        'aria-invalid:border-red-500/60 aria-invalid:ring-[3px] aria-invalid:ring-red-500/20',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
