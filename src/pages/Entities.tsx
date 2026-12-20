import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, cx, EmptyState } from '../components/ui';
import { domainMeta, domainOf, entityIcon, entityName, isActive, tileColor } from '../ha/domains';
import { canDelete } from '../ha/types';
import { formatState, slugify } from '../lib/format';
import { navigate } from '../lib/router';
import { areaIdOf, useHa } from '../store';

const PAGE = 120;

/** Listado completo de entidades con búsqueda y filtros. */
export function EntitiesPage() {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const devices = useHa((s) => s.devices);
  const areas = useHa((s) => s.areas);
  const openEntity = useHa((s) => s.openEntity);
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<string | null>(null);
  const [area, setArea] = useState<string>('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const areaNames = useMemo(() => Object.fromEntries(areas.map((a) => [a.area_id, a.name])), [areas]);

  const rows = useMemo(
    () =>
      Object.values(entities).map((e) => {
        const reg = registry[e.entity_id];
        const areaId = areaIdOf(e.entity_id, registry, devices);
        const name = entityName(e, reg);
        return { e, reg, name, areaId, domain: domainOf(e.entity_id), search: `${slugify(name)} ${e.entity_id} ${slugify(areaId ? (areaNames[areaId] ?? '') : '')}` };
      }),
    [entities, registry, devices, areaNames],
  );

  const domainCounts = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.domain, (m.get(r.domain) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const q = slugify(query);
  const filtered = rows
    .filter((r) => !domain || r.domain === domain)
    .filter((r) => !area || (area === '__none' ? !r.areaId : r.areaId === area))
    .filter((r) => !onlyMine || canDelete(r.reg))
    .filter((r) => !q || r.search.includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Entidades</h1>
          <p className="text-muted">{rows.length} en total. Tocá cualquiera para controlarla o editarla.</p>
        </div>
        <Button variant="primary" icon="mdi:plus" onClick={() => navigate('/create')}>
          Nueva entidad
        </Button>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Icon name="mdi:magnify" size={20} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className="field !pl-11"
            placeholder="Buscar por nombre, ID o habitación…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        <select className="field sm:!w-56" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Habitación">
          <option value="">Todas las habitaciones</option>
          <option value="__none">Sin habitación</option>
          {areas.map((a) => (
            <option key={a.area_id} value={a.area_id}>{a.name}</option>
          ))}
        </select>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        <FilterChip active={!domain && !onlyMine} onClick={() => { setDomain(null); setOnlyMine(false); }} label="Todas" />
        <FilterChip active={onlyMine} onClick={() => setOnlyMine(!onlyMine)} label="Creadas por mí" icon="mdi:account-edit-outline" />
        {domainCounts.map(([d, n]) => (
          <FilterChip key={d} active={domain === d} onClick={() => setDomain(domain === d ? null : d)} label={domainMeta(d).label} icon={domainMeta(d).icon} count={n} />
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon="mdi:magnify-close" title="Sin resultados">Probá con otra búsqueda o quitá algún filtro.</EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          {filtered.slice(0, limit).map(({ e, reg, name, areaId }) => {
            const active = isActive(e);
            return (
              <li key={e.entity_id}>
                <button onClick={() => openEntity(e.entity_id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2">
                  <span
                    className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', active ? 'text-[#10131a]' : 'bg-surface-3 text-muted')}
                    style={active ? { background: tileColor(e) } : undefined}
                  >
                    <Icon name={entityIcon(e, reg)} size={22} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{name}</span>
                    <span className="block truncate font-mono text-xs text-faint">{e.entity_id}</span>
                  </span>
                  {areaId && (
                    <span className="hidden shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted sm:inline">{areaNames[areaId]}</span>
                  )}
                  {reg?.hidden_by && <Icon name="mdi:eye-off-outline" size={18} className="shrink-0 text-faint" />}
                  <span className="max-w-24 shrink-0 truncate text-right text-sm text-muted tabular-nums sm:max-w-36">{formatState(e)}</span>
                  <Icon name="mdi:chevron-right" size={20} className="hidden shrink-0 text-faint sm:block" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && (
        <div className="text-center">
          <Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Mostrar más ({filtered.length - limit})</Button>
        </div>
      )}
    </div>
  );
}

function FilterChip({ active, onClick, label, icon, count }: { active: boolean; onClick: () => void; label: string; icon?: string; count?: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition',
        active ? 'bg-fg text-bg' : 'bg-surface text-muted ring-1 ring-line hover:text-fg',
      )}
    >
      {icon && <Icon name={icon} size={16} />}
      {label}
      {count != null && <span className={cx('text-xs', active ? 'opacity-70' : 'text-faint')}>{count}</span>}
    </button>
  );
}
