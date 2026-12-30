import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { addMonthsToKey, formatMonth, monthName, type MonthKey } from '../../lib/date';

interface MonthPickerProps {
  value: MonthKey;
  onChange: (month: MonthKey) => void;
  label?: string;
  /** Show previous/next arrows beside the button. */
  steppers?: boolean;
  align?: 'left' | 'right';
}

export function MonthPicker({ value, onChange, label = 'Select month', steppers = true, align = 'right' }: MonthPickerProps) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedYear = Number(value.slice(0, 4));
  const selectedMonth = Number(value.slice(5, 7));

  useEffect(() => {
    if (!open) return;
    setYear(selectedYear);
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, selectedYear]);

  const stepButton =
    'grid size-10 place-items-center rounded-xl border border-line bg-white/[0.04] text-fg-2 hover:bg-white/[0.06] hover:text-fg';

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5">
      {steppers && (
        <button type="button" className={stepButton} onClick={() => onChange(addMonthsToKey(value, -1))} aria-label="Previous month">
          <ChevronLeft className="size-4" />
        </button>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${formatMonth(value)}`}
        className="flex h-10 min-w-[10.5rem] items-center justify-center gap-2 rounded-xl border border-line bg-white/[0.04] px-3.5 text-sm font-medium text-fg hover:border-line-strong hover:bg-white/[0.07]"
      >
        <CalendarDays className="size-4 text-teal" aria-hidden />
        {formatMonth(value)}
      </button>
      {steppers && (
        <button type="button" className={stepButton} onClick={() => onChange(addMonthsToKey(value, 1))} aria-label="Next month">
          <ChevronRight className="size-4" />
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute top-12 z-40 w-72 rounded-2xl border border-line-strong bg-elevated/95 p-4 backdrop-blur-xl shadow-[var(--shadow-pop)] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <button type="button" className="rounded-lg p-1.5 text-fg-2 hover:bg-white/[0.06]" onClick={() => setYear((y) => y - 1)} aria-label="Previous year">
              <ChevronLeft className="size-4" />
            </button>
            <span className="font-display text-base font-semibold text-fg">{year}</span>
            <button type="button" className="rounded-lg p-1.5 text-fg-2 hover:bg-white/[0.06]" onClick={() => setYear((y) => y + 1)} aria-label="Next year">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
              const active = year === selectedYear && m === selectedMonth;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onChange(`${year}-${String(m).padStart(2, '0')}`);
                    setOpen(false);
                  }}
                  aria-pressed={active}
                  className={`rounded-lg py-2 text-sm font-medium transition-colors ${
                    active ? 'bg-teal-deep font-semibold text-[#effaf6]' : 'text-fg-2 hover:bg-white/[0.06] hover:text-fg'
                  }`}
                >
                  {monthName(m, 'short')}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
