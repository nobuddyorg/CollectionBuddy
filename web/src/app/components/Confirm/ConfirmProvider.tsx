'use client';

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';

import { useI18n } from '../../i18n/useI18n';
import CenteredModal from '../CenteredModal';
import { buttonClasses, filledButtonClasses } from '../ui/buttonClasses';

type Tone = 'destructive' | 'primary';
type ConfirmFunction = (
  message: string,
  /** `primary` for a question that loses nothing: red is for what is gone afterwards. */
  options?: { tone: Tone },
) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFunction | undefined>(undefined);

export function useConfirm(): ConfirmFunction {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return context;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [question, setQuestion] = useState<{
    message: string;
    tone: Tone;
  } | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<ConfirmFunction>((message, options) => {
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      setQuestion({ message, tone: options?.tone ?? 'destructive' });
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setQuestion(null);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <CenteredModal
        open={question !== null}
        onOpenChange={() => settle(false)}
        title={t('common.confirm')}
        description={question?.message ?? ''}
        role="alertdialog"
        initialFocusRef={cancelRef}
      >
        <div className="flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            data-testid="confirm-cancel"
            onClick={() => settle(false)}
            className={buttonClasses()}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            data-testid="confirm-accept"
            onClick={() => settle(true)}
            className={filledButtonClasses(question?.tone ?? 'destructive')}
          >
            {t('common.confirm')}
          </button>
        </div>
      </CenteredModal>
    </ConfirmContext.Provider>
  );
}
