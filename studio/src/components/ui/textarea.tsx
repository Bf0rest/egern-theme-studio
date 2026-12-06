import * as React from 'react';
import { cn } from '../../lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-20 w-full rounded-md border border-white/12 bg-zinc-950/50 px-3 py-2 text-sm text-zinc-100 shadow-sm outline-none transition-[color,box-shadow,border-color] placeholder:text-zinc-500 selection:bg-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-indigo-500/60 focus-visible:ring-[3px] focus-visible:ring-indigo-500/25',
        'aria-invalid:border-red-500/60 aria-invalid:ring-[3px] aria-invalid:ring-red-500/20',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
