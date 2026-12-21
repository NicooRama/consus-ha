import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useHa } from '../store';
import { Icon } from './Icon';

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

// ---------- Botón ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110 shadow-[0_8px_24px_-10px_var(--accent)]',
  secondary: 'bg-surface-2 text-fg border border-line hover:bg-surface-3',
  ghost: 'text-muted hover:text-fg hover:bg-surface-2',
  danger: 'bg-danger/12 text-danger hover:bg-danger/20',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: string;
  loading?: boolean;
  size?: 'md' | 'lg' | 'sm';
}

export function Button({ variant = 'secondary', icon, loading, size = 'md', className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-2xl font-medium transition active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none',
        size === 'lg' ? 'h-13 px-6 text-base' : size === 'sm' ? 'h-9 px-3 text-sm' : 'h-11 px-4 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Spinner size={18} /> : icon && <Icon name={icon} size={size === 'sm' ? 18 : 20} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx('grid h-10 w-10 place-items-center rounded-full text-muted transition hover:bg-surface-3 hover:text-fg active:scale-90', className)}
    >
      <Icon name={icon} size={22} />
    </button>
  );
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-label="Cargando">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ---------- Segmented control ----------
interface SegmentedProps<T extends string> {
  value: T;
  options: Array<{ value: T; label: string; icon?: string }>;
  onChange: (v: T) => void;
  className?: string;
}

export function Segmented<T extends string>({ value, options, onChange, className }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" className={cx('flex gap-1 rounded-2xl bg-surface-2 p-1 border border-line', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition',
            value === o.value ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg',
          )}
        >
          {o.icon && <Icon name={o.icon} size={18} />}
          <span className="truncate">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- Switch ----------
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50', checked ? 'bg-accent' : 'bg-surface-3')}
    >
      <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
    </button>
  );
}

// ---------- Slider ----------
interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  format?: (v: number) => string;
  onCommit: (v: number) => void;
  fill?: string;
  track?: string;
  disabled?: boolean;
}

/** Slider grande y táctil. Envía el valor con un pequeño debounce para no saturar a Home Assistant. */
export function Slider({ value, min = 0, max = 100, step = 1, label, format, onCommit, fill, track, disabled }: SliderProps) {
  const [local, setLocal] = useState(value);
  const editing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!editing.current) setLocal(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pct = max > min ? ((local - min) / (max - min)) * 100 : 0;
  return (
    <label className="block">
      {label && (
        <span className="mb-2 flex items-baseline justify-between text-sm">
          <span className="text-muted">{label}</span>
          <span className="font-semibold tabular-nums">{format ? format(local) : local}</span>
        </span>
      )}
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={local}
        disabled={disabled}
        data-track={!!track}
        style={{ '--pct': `${pct}%`, '--fill': fill, '--track': track } as CSSProperties}
        onChange={(e) => {
          const v = Number(e.target.value);
          setLocal(v);
          editing.current = true;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            onCommit(v);
            setTimeout(() => (editing.current = false), 800);
          }, 220);
        }}
      />
    </label>
  );
}

// ---------- Modal / bottom sheet ----------
export function Sheet({ open, onClose, children, label, size = 'md' }: { open: boolean; onClose: () => void; children: ReactNode; label: string; size?: 'md' | 'lg' | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={cx(
          'relative flex max-h-[94dvh] w-full animate-sheet flex-col overflow-hidden rounded-t-[28px] border border-line bg-surface shadow-2xl sm:rounded-[28px]',
          size === 'xl' ? 'sm:max-w-5xl' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-surface-3 sm:hidden" />
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ---------- Toasts ----------
export function Toasts() {
  const toasts = useHa((s) => s.toasts);
  const dismiss = useHa((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cx(
            'pointer-events-auto flex max-w-md animate-toast items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-xl backdrop-blur-md',
            t.kind === 'error' ? 'border-danger/40 bg-[color-mix(in_srgb,var(--danger)_14%,var(--surface))]' : 'border-line bg-surface/95',
          )}
        >
          <Icon
            name={t.kind === 'error' ? 'mdi:alert-circle' : t.kind === 'success' ? 'mdi:check-circle' : 'mdi:information'}
            size={20}
            className={cx('mt-px shrink-0', t.kind === 'error' ? 'text-danger' : t.kind === 'success' ? 'text-success' : 'text-accent')}
          />
          <span className="flex-1">{t.message}</span>
          <button onClick={() => dismiss(t.id)} className="text-faint hover:text-fg" aria-label="Cerrar">
            <Icon name="mdi:close" size={18} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------- Otros ----------
export function EmptyState({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-surface-2 text-muted">
        <Icon name={icon} size={32} />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function FieldLabel({ children, help, htmlFor }: { children: ReactNode; help?: ReactNode; htmlFor?: string }) {
  return (
    <div className="mb-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {children}
      </label>
      {help && <p className="mt-0.5 text-xs text-muted">{help}</p>}
    </div>
  );
}

export function useLongPress(onLongPress: () => void, ms = 450) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fired = useRef(false);
  const start = () => {
    fired.current = false;
    timer.current = setTimeout(() => {
      fired.current = true;
      navigator.vibrate?.(15);
      onLongPress();
    }, ms);
  };
  const cancel = () => clearTimeout(timer.current);
  return {
    handlers: { onPointerDown: start, onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel },
    /** true si el último gesto fue un long-press (para ignorar el click siguiente). */
    consumed: () => {
      const f = fired.current;
      fired.current = false;
      return f;
    },
  };
}
