import { cardGridSize, cardLabel, GRID_COLUMNS, withGridSize, type LCard } from '../../ha/lovelace';
import { Icon } from '../Icon';
import { Button, cx, FieldLabel, IconButton, Sheet, Switch } from '../ui';

/**
 * Tamaño y posición de una tarjeta dentro de su sección: ancho y columna de inicio sobre la grilla
 * de la sección (12 columnas por cada columna de la vista) y alto en filas.
 */
export function CardLayoutSheet({ card, sectionSpan, onChange, onClose }: { card: LCard; sectionSpan: number; onChange: (c: LCard) => void; onClose: () => void }) {
  const total = GRID_COLUMNS * Math.max(1, sectionSpan);
  const size = cardGridSize(card);
  const width = size.columns === 'full' ? total : Math.max(1, Math.min(size.columns, total));
  const start = size.start ? Math.min(size.start, total - width + 1) : null;
  const rows = size.rows;

  const set = (patch: Parameters<typeof withGridSize>[1]) => onChange(withGridSize(card, patch));
  const setWidth = (w: number) => {
    const nw = Math.max(1, Math.min(total, w));
    set({ columns: nw === total ? 'full' : nw, start: start ? Math.min(start, total - nw + 1) : undefined });
  };
  // Atajos de ancho en fracciones de la sección.
  const presets = [
    { label: '¼', w: total / 4 },
    { label: '⅓', w: total / 3 },
    { label: '½', w: total / 2 },
    { label: '⅔', w: (total * 2) / 3 },
    { label: '¾', w: (total * 3) / 4 },
    { label: 'Todo', w: total },
  ].filter((p) => Number.isInteger(p.w));

  return (
    <Sheet open onClose={onClose} label="Tamaño y posición">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <div className="mr-auto min-w-0">
          <h2 className="text-lg font-semibold">Tamaño y posición</h2>
          <p className="truncate text-sm text-muted">{cardLabel(card)}</p>
        </div>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </div>
      <div className="space-y-6 overflow-y-auto p-5">
        <div>
          <FieldLabel help={start ? 'Tocá una columna para que la tarjeta empiece ahí.' : 'La tarjeta se acomoda sola en el primer lugar libre. Tocá una columna para fijarla.'}>
            Posición en la sección
          </FieldLabel>
          <div className="grid gap-1 rounded-2xl bg-surface-2 p-2" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
            {Array.from({ length: total }, (_, i) => {
              const col = i + 1;
              const s = start ?? 1;
              const inside = col >= s && col < s + width;
              const canStart = col + width - 1 <= total;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => set({ start: Math.min(col, total - width + 1) })}
                  title={canStart ? `Empezar en la columna ${col}` : `Empezar lo más a la derecha posible`}
                  className={cx(
                    'h-10 rounded-md transition',
                    inside ? (start ? 'bg-accent' : 'bg-accent/45') : 'bg-surface-3 hover:bg-accent/25',
                    (i % GRID_COLUMNS === 0 && i > 0) && 'ml-1',
                  )}
                  aria-label={`Columna ${col}`}
                />
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <p className="flex-1 text-xs text-faint">
              {start ? `Columnas ${start} a ${start + width - 1} de ${total}` : `Ocupa ${width} de ${total} columnas`}
              {sectionSpan > 1 && ` · la sección tiene ${sectionSpan} columnas de ancho`}
            </p>
            <Switch checked={!start} onChange={(auto) => set({ start: auto ? undefined : 1 })} label="Automática" />
          </div>
        </div>

        <div>
          <FieldLabel>Ancho</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Stepper value={width} min={1} max={total} onChange={setWidth} suffix={`/ ${total}`} />
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setWidth(p.w)}
                className={cx('rounded-full border px-3 py-1.5 text-sm transition', width === p.w ? 'border-accent bg-accent/12 text-fg' : 'border-line text-muted hover:text-fg')}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <FieldLabel help="Cada fila mide 56px. Automático: según el contenido.">Alto</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => set({ rows: 'auto' })}
              className={cx('rounded-full border px-3 py-1.5 text-sm transition', rows === 'auto' ? 'border-accent bg-accent/12 text-fg' : 'border-line text-muted hover:text-fg')}
            >
              Automático
            </button>
            <Stepper value={rows === 'auto' ? 0 : rows} min={1} max={12} onChange={(r) => set({ rows: r })} suffix={rows === 'auto' ? 'filas' : rows === 1 ? 'fila' : 'filas'} placeholder={rows === 'auto'} />
          </div>
        </div>

        <p className="flex gap-2 text-xs text-faint">
          <Icon name="mdi:information-outline" size={16} className="shrink-0" />
          El ancho y el alto se guardan como en Home Assistant. La posición fija es propia de esta app: en Home Assistant la tarjeta se acomoda sola.
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>Listo</Button>
        </div>
      </div>
    </Sheet>
  );
}

function Stepper({ value, min, max, onChange, suffix, placeholder }: { value: number; min: number; max: number; onChange: (v: number) => void; suffix?: string; placeholder?: boolean }) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-line p-1">
      <IconButton icon="mdi:minus" label="Menos" className="h-8 w-8" disabled={!placeholder && value <= min} onClick={() => onChange(placeholder ? min : Math.max(min, value - 1))} />
      <span className="min-w-14 text-center text-sm tabular-nums">
        {placeholder ? '–' : value} {suffix && <span className="text-faint">{suffix}</span>}
      </span>
      <IconButton icon="mdi:plus" label="Más" className="h-8 w-8" disabled={!placeholder && value >= max} onClick={() => onChange(placeholder ? min : Math.min(max, value + 1))} />
    </div>
  );
}
