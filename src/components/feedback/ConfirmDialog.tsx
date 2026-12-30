import { AlertTriangle } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
  /** Optional checkbox (e.g. "also delete generated expenses"). */
  option?: { label: string; defaultChecked?: boolean };
}

export interface ConfirmResult {
  confirmed: boolean;
  optionChecked: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<ConfirmResult>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [checked, setChecked] = useState(false);
  const resolver = useRef<((result: ConfirmResult) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((next) => {
    setOptions(next);
    setChecked(next.option?.defaultChecked ?? false);
    return new Promise<ConfirmResult>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (confirmed: boolean) => {
    resolver.current?.({ confirmed, optionChecked: checked });
    resolver.current = null;
    setOptions(null);
  };

  const danger = (options?.tone ?? 'danger') === 'danger';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={options !== null}
        onClose={() => close(false)}
        title={options?.title ?? ''}
        width="28rem"
        footer={
          <>
            {/* Focus starts on Cancel so Enter never confirms a destructive action by accident. */}
            <Button variant="secondary" onClick={() => close(false)} data-autofocus>
              Cancel
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} onClick={() => close(true)}>
              {options?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        <div className="flex gap-4">
          {danger && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-negative/12 text-negative">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
          )}
          <div className="text-sm leading-relaxed text-fg-2">
            {options?.message}
            {options?.option && (
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-white/[0.035] p-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 size-4 accent-teal-deep"
                />
                <span>{options.option.label}</span>
              </label>
            )}
          </div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}
