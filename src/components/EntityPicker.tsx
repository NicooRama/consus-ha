import { useMemo, useState } from 'react';
import { domainOf, entityIcon, entityName } from '../ha/domains';
import type { HassEntity } from '../ha/types';
import { formatState, slugify } from '../lib/format';
import { useHa } from '../store';
import { Icon } from './Icon';
import { cx } from './ui';

interface Props {
  /** Filtra por dominio (p. ej. 'light'); vacío = todos. */
  domains?: string[];
  selected: string[];
  onToggle: (entityId: string) => void;
  multiple?: boolean;
  maxHeight?: string;
  /** Filtro adicional (p. ej. solo entidades numéricas). */
  filter?: (e: HassEntity) => boolean;
  /**
   * Entidades que existen pero no se pueden elegir acá, con el motivo. No se listan de entrada: aparecen
   * (deshabilitadas y al final) solo al buscar, para que se entienda por qué no se pueden agregar.
   */
  blockedReason?: (e: HassEntity) => string | null;
}

/** Lista buscable de entidades (selección simple o múltiple). */
export function EntityPicker({ domains, selected, onToggle, multiple = true, maxHeight = 'max-h-72', filter, blockedReason }: Props) {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = slugify(query);
    return Object.values(entities)
      .filter((e) => !domains?.length || domains.includes(domainOf(e.entity_id)))
      .filter((e) => !filter || filter(e))
      .map((e) => ({ e, name: entityName(e, registry[e.entity_id]), blocked: selected.includes(e.entity_id) ? null : (blockedReason?.(e) ?? null) }))
      .filter(({ blocked }) => !blocked || q)
      .filter(({ e, name }) => !q || slugify(name).includes(q) || e.entity_id.includes(q))
      .sort(
        (a, b) =>
          Number(!!a.blocked) - Number(!!b.blocked) ||
          Number(selected.includes(b.e.entity_id)) - Number(selected.includes(a.e.entity_id)) ||
          a.name.localeCompare(b.name, 'es'),
      )
      .slice(0, 150);
  }, [entities, registry, domains, query, selected, filter, blockedReason]);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface-2">
      <div className="relative border-b border-line">
        <Icon name="mdi:magnify" size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input className="w-full bg-transparent py-3 pl-10 pr-3 text-sm outline-none placeholder:text-faint" placeholder="Buscar entidad…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ul className={cx('overflow-y-auto p-1.5', maxHeight)} role="listbox" aria-multiselectable={multiple}>
        {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No hay entidades que coincidan.</li>}
        {list.map(({ e, name, blocked }) => {
          const on = selected.includes(e.entity_id);
          if (blocked) {
            return (
              <li key={e.entity_id} className="flex items-start gap-3 rounded-xl px-2.5 py-2 opacity-60" aria-disabled="true">
                <Icon name={entityIcon(e, registry[e.entity_id])} size={20} className="mt-0.5 shrink-0 text-faint" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{name}</span>
                  <span className="block truncate font-mono text-[11px] text-faint">{e.entity_id}</span>
                  <span className="mt-0.5 block text-xs text-muted">{blocked}</span>
                </span>
                <Icon name="mdi:cancel" size={18} className="mt-0.5 shrink-0 text-faint" />
              </li>
            );
          }
          return (
            <li key={e.entity_id}>
              <button
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onToggle(e.entity_id)}
                className={cx('flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition', on ? 'bg-accent/12' : 'hover:bg-surface-3')}
              >
                <Icon name={entityIcon(e, registry[e.entity_id])} size={20} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{name}</span>
                  <span className="block truncate font-mono text-[11px] text-faint">{e.entity_id}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{formatState(e)}</span>
                {multiple && (
                  <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-md border', on ? 'border-accent bg-accent text-accent-fg' : 'border-line')}>
                    {on && <Icon name="mdi:check" size={16} />}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
