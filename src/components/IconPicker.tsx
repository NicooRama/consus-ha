import { useMemo, useState } from 'react';
import { slugify } from '../lib/format';
import { ALL_ICONS, ICON_CATALOG } from '../lib/iconCatalog';
import { isCustomIcon } from '../lib/customIcons';
import { Icon, iconExists, useIconModule } from './Icon';
import { cx } from './ui';

interface Props {
  value: string | null;
  onChange: (icon: string | null) => void;
  suggestions?: string[];
  /** Ícono que se usa si no se elige ninguno (se muestra como "Automático"). */
  fallback?: string;
}

/** Selector de íconos con búsqueda en español, sugerencias y entrada libre "mdi:…". */
export function IconPicker({ value, onChange, suggestions = [], fallback }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const mod = useIconModule();

  const q = slugify(query).replace(/_/g, ' ');
  const results = useMemo(() => {
    if (!q) return null;
    return ALL_ICONS.filter((i) => i.tags.includes(q) || i.icon.includes(q.replace(/ /g, '-')));
  }, [q]);
  const custom = query.trim().toLowerCase();
  const customValid = custom.startsWith('mdi:') && iconExists(mod, custom);

  const pick = (icon: string | null) => {
    onChange(icon);
    setOpen(false);
    setQuery('');
  };

  const grid = (icons: string[]) => (
    <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
      {icons.map((icon) => (
        <button
          key={icon}
          type="button"
          title={icon}
          onClick={() => pick(icon)}
          className={cx(
            'grid aspect-square place-items-center rounded-xl transition hover:bg-surface-3',
            value === icon ? 'bg-accent text-accent-fg hover:bg-accent' : 'text-muted hover:text-fg',
          )}
        >
          <Icon name={icon} size={22} />
        </button>
      ))}
    </div>
  );

  return (
    <div className="rounded-2xl border border-line bg-surface-2">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 p-2.5 text-left" aria-expanded={open}>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-3">
          <Icon name={value ?? fallback ?? 'mdi:shape-outline'} size={22} />
        </span>
        <span className="flex-1 text-sm">
          {value ? <span className="font-mono text-xs">{value}</span> : <span className="text-muted">Automático</span>}
          {value && isCustomIcon(value) && <span className="block text-xs text-amber-400">Ícono propio de esta app: en Home Assistant no se ve.</span>}
        </span>
        <span className="text-sm font-medium text-accent">{open ? 'Listo' : 'Cambiar'}</span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-line p-3">
          <div className="relative">
            <Icon name="mdi:magnify" size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              autoFocus
              className="field pl-10"
              placeholder="Buscar: luz, puerta, riego… o escribí mdi:nombre"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {custom.startsWith('mdi:') && (
            <button
              type="button"
              disabled={!customValid}
              onClick={() => pick(custom)}
              className="flex w-full items-center gap-3 rounded-xl bg-surface-3 p-2.5 text-left text-sm disabled:opacity-50"
            >
              <Icon name={customValid ? custom : 'mdi:help-circle-outline'} size={22} />
              {customValid ? <>Usar <span className="font-mono">{custom}</span></> : 'Ese ícono no existe en Material Design Icons'}
            </button>
          )}

          {results ? (
            results.length ? (
              grid(results.map((r) => r.icon))
            ) : (
              !custom.startsWith('mdi:') && (
                <p className="py-4 text-center text-sm text-muted">
                  Sin resultados. Podés buscar en{' '}
                  <a className="text-accent underline" href="https://pictogrammers.com/library/mdi/" target="_blank" rel="noreferrer">
                    pictogrammers.com
                  </a>{' '}
                  y escribir <span className="font-mono">mdi:nombre</span>.
                </p>
              )
            )
          ) : (
            <div className="max-h-72 space-y-4 overflow-y-auto pr-1">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Sugeridos</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => pick(null)}
                    className={cx('rounded-xl px-3 py-2 text-sm', value === null ? 'bg-accent text-accent-fg' : 'bg-surface-3 text-muted hover:text-fg')}
                  >
                    Automático
                  </button>
                </div>
                {suggestions.length > 0 && <div className="mt-2">{grid(suggestions)}</div>}
              </div>
              {ICON_CATALOG.map((c) => (
                <div key={c.name}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">{c.name}</p>
                  {grid(c.icons.map(([i]) => i))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
