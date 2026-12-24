import type React from 'react';

export type ModalSize = 'default' | 'full' | 'full-on-phone';

export type CenteredModalProps = {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  title: string;
  /** Rendered above the content and wired to `aria-describedby`, e.g. a confirm's question. */
  description?: string;
  children: React.ReactNode;
  /** False where a stray click outside must not discard work in progress; Escape and the close button still close. */
  closeOnBackdrop?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** 'full' fills the viewport (the map); 'full-on-phone' only below `sm` (a long list or form); default is a centred, width-capped panel. */
  size?: ModalSize;
  /** 'alertdialog' announces an interruption requiring a response: confirms, not forms. */
  role?: 'dialog' | 'alertdialog';
};
