import * as React from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            'group toast !justify-center !rounded-lg !border-white/12 !bg-[#1b1b1f] !text-center !text-zinc-100 !shadow-2xl',
          content: 'w-full !items-center text-center',
          title: 'w-full text-center',
          description: 'w-full text-center !text-zinc-400',
          actionButton: '!bg-indigo-500 !text-white',
          cancelButton: '!bg-white/10 !text-zinc-300',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
