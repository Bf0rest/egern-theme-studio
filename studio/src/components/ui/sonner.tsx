import * as React from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      duration={1600}
      className="toaster group pointer-events-none"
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
            'group toast !pointer-events-none !justify-center !rounded-lg !border-border !bg-popover !text-center !text-popover-foreground !shadow-2xl',
          content: 'w-full !items-center text-center',
          title: 'w-full text-center',
          description: 'w-full text-center !text-muted-foreground',
          actionButton: '!bg-primary !text-primary-foreground',
          cancelButton: '!bg-secondary !text-secondary-foreground',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
