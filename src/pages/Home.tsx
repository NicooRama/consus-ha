import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Tile } from '../components/Tile';
import { Button, cx, EmptyState } from '../components/ui';
import { domainOf, entityIcon, entityName, HOME_DOMAINS, isOpening } from '../ha/domains';
import type { Area, HassEntity } from '../ha/types';
import { formatNumber, numericState } from '../lib/format';
import { navigate } from '../lib/router';
import { areaIdOf, runService, useHa } from '../store';

const DOMAIN_ORDER = ['climate', 'light', 'switch', 'fan', 'cover', 'media_player', 'lock', 'vacuum', 'input_boolean', 'input_select', 'input_number', 'input_button', 'button', 'counter', 'timer', 'binary_sensor', 'sensor'];
const order = (e: HassEntity) => {
  const i = DOMAIN_ORDER.indexOf(domainOf(e.entity_id));
  return i < 0 ? 99 : i;
};

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function HomePage() {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const devices = useHa((s) => s.devices);
  const areas = useHa((s) => s.areas);
  const favorites = useHa((s) => s.favorites);
  const [selectedArea, setSelectedArea] = useState<string | 'all'>('all');
  const now = useClock();

  const { byArea, unassigned, scenes, all } = useMemo(() => {
    const byArea = new Map<string, HassEntity[]>();
    const unassigned: HassEntity[] = [];
    const scenes: HassEntity[] = [];
    const all: HassEntity[] = [];
    for (const e of Object.values(entities)) {
      const reg = registry[e.entity_id];
      if (reg?.hidden_by || reg?.disabled_by || reg?.entity_category) continue;
      const d = domainOf(e.entity_id);
      if (d === 'scene' || d === 'script') {
        scenes.push(e);
        continue;
      }
      if (!HOME_DOMAINS.has(d)) continue;
      all.push(e);
      const areaId = areaIdOf(e.entity_id, registry, devices);
      if (areaId) {
        if (!byArea.has(areaId)) byArea.set(areaId, []);
        byArea.get(areaId)!.push(e);
      } else if (d !== 'sensor' && d !== 'binary_sensor') {
        // Sensores sin habitación se omiten en Inicio para no saturar (están en Entidades).
        unassigned.push(e);
      }
    }
    const sort = (list: HassEntity[]) => list.sort((a, b) => order(a) - order(b) || entityName(a, registry[a.entity_id]).localeCompare(entityName(b, registry[b.entity_id]), 'es'));
    byArea.forEach(sort);
    sort(unassigned);
    scenes.sort((a, b) => domainOf(b.entity_id).localeCompare(domainOf(a.entity_id)) || entityName(a).localeCompare(entityName(b), 'es'));
    return { byArea, unassigned, scenes, all };
  }, [entities, registry, devices]);

  const favEntities = favorites.map((id) => entities[id]).filter(Boolean);
  const visibleAreas = areas.filter((a) => byArea.has(a.area_id));
  const shownAreas = selectedArea === 'all' ? visibleAreas : visibleAreas.filter((a) => a.area_id === selectedArea);

  if (all.length === 0 && scenes.length === 0) {
    return (
      <EmptyState icon="mdi:home-plus-outline" title="Tu casa está vacía" action={<Button variant="primary" icon="mdi:plus" onClick={() => navigate('/create')}>Crear mi primera entidad</Button>}>
        Todavía no hay dispositivos para mostrar. Agregá integraciones en Home Assistant o creá entidades virtuales desde acá.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted first-letter:uppercase">{now.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{greeting()}</h1>
        </div>
        <Summary entities={all} />
      </header>

      {scenes.length > 0 && (
        <section aria-label="Escenas y rutinas">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {scenes.map((s) => (
              <SceneChip key={s.entity_id} e={s} />
            ))}
          </div>
        </section>
      )}

      {visibleAreas.length > 1 && (
        <nav aria-label="Filtrar por habitación" className="no-scrollbar sticky top-0 z-20 -mx-4 flex gap-2 overflow-x-auto bg-bg/85 px-4 py-2 backdrop-blur md:mx-0 md:px-0">
          <AreaPill active={selectedArea === 'all'} onClick={() => setSelectedArea('all')} icon="mdi:home-outline" label="Todo" />
          {visibleAreas.map((a) => (
            <AreaPill key={a.area_id} active={selectedArea === a.area_id} onClick={() => setSelectedArea(a.area_id)} icon={a.icon || 'mdi:texture-box'} label={a.name} />
          ))}
        </nav>
      )}

      {selectedArea === 'all' && favEntities.length > 0 && (
        <Section title="Favoritos" icon="mdi:star">
          <Grid entities={favEntities} />
        </Section>
      )}

      {shownAreas.map((a) => (
        <AreaSection key={a.area_id} area={a} entities={byArea.get(a.area_id)!} />
      ))}

      {selectedArea === 'all' && unassigned.length > 0 && (
        <Section title="Sin habitación" icon="mdi:home-off-outline" hint="Asigná una habitación desde los ajustes de cada entidad.">
          <Grid entities={unassigned} />
        </Section>
      )}
    </div>
  );
}

function Summary({ entities }: { entities: HassEntity[] }) {
  const lightsOn = entities.filter((e) => domainOf(e.entity_id) === 'light' && e.state === 'on');
  const openings = entities.filter((e) => isOpening(e) && e.state === 'on');
  const temps = entities.filter((e) => domainOf(e.entity_id) === 'sensor' && e.attributes.device_class === 'temperature').map(numericState).filter((v): v is number => v != null);
  const avg = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
  const playing = entities.filter((e) => domainOf(e.entity_id) === 'media_player' && e.state === 'playing');
  const openEntity = useHa((s) => s.openEntity);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-wrap gap-2">
      {lightsOn.length > 0 ? (
        <button
          onClick={async () => {
            setBusy(true);
            await runService('light', 'turn_off', lightsOn.map((l) => l.entity_id));
            setBusy(false);
          }}
          disabled={busy}
          className="group flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 py-1.5 pl-3 pr-1.5 text-sm"
          title="Apagar todas las luces"
        >
          <Icon name="mdi:lightbulb-on" size={18} className="text-amber-400" />
          {lightsOn.length} {lightsOn.length === 1 ? 'luz encendida' : 'luces encendidas'}
          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-medium text-amber-300 group-hover:bg-amber-400 group-hover:text-black">Apagar</span>
        </button>
      ) : (
        <Chip icon="mdi:lightbulb-outline">Luces apagadas</Chip>
      )}
      {avg != null && <Chip icon="mdi:thermometer">{formatNumber(avg)}° promedio</Chip>}
      {openings.length > 0 && (
        <button onClick={() => openEntity(openings[0].entity_id)} className="flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-sm">
          <Icon name="mdi:door-open" size={18} className="text-rose-400" />
          {openings.length === 1 ? `${entityName(openings[0])} abierta` : `${openings.length} aberturas abiertas`}
        </button>
      )}
      {playing.map((p) => (
        <button key={p.entity_id} onClick={() => openEntity(p.entity_id)} className="flex max-w-56 items-center gap-2 rounded-full border border-pink-400/30 bg-pink-400/10 px-3 py-1.5 text-sm">
          <Icon name="mdi:play-circle" size={18} className="shrink-0 text-pink-400" />
          <span className="truncate">{p.attributes.media_title ?? entityName(p)}</span>
        </button>
      ))}
    </div>
  );
}

function Chip({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-muted">
      <Icon name={icon} size={18} />
      {children}
    </span>
  );
}

function SceneChip({ e }: { e: HassEntity }) {
  const reg = useHa((s) => s.registry[e.entity_id]);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const run = async () => {
    setState('busy');
    const ok = await runService(domainOf(e.entity_id), 'turn_on', e.entity_id);
    setState(ok ? 'done' : 'idle');
    if (ok) setTimeout(() => setState('idle'), 1400);
  };
  return (
    <button
      onClick={() => void run()}
      onContextMenu={(ev) => {
        ev.preventDefault();
        useHa.getState().openEntity(e.entity_id);
      }}
      className={cx(
        'flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-medium transition active:scale-95',
        state === 'done' ? 'border-success/40 bg-success/12 text-success' : 'border-line bg-surface hover:bg-surface-2',
      )}
    >
      <Icon name={state === 'done' ? 'mdi:check' : entityIcon(e, reg)} size={20} className={state === 'done' ? '' : 'text-[#c084fc]'} />
      {entityName(e, reg)}
    </button>
  );
}

function AreaPill({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: string; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition',
        active ? 'bg-fg text-bg' : 'bg-surface text-muted ring-1 ring-line hover:text-fg',
      )}
    >
      <Icon name={icon} size={18} />
      {label}
    </button>
  );
}

function Section({ title, icon, hint, right, children }: { title: string; icon: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2.5">
        <Icon name={icon} size={22} className="text-muted" />
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="ml-auto flex items-center gap-2">{right}</div>
      </div>
      {hint && <p className="-mt-2 mb-3 text-xs text-faint">{hint}</p>}
      {children}
    </section>
  );
}

function Grid({ entities }: { entities: HassEntity[] }) {
  const registry = useHa((s) => s.registry);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
      {entities.map((e) => (
        <Tile key={e.entity_id} entity={e} reg={registry[e.entity_id]} />
      ))}
    </div>
  );
}

function AreaSection({ area, entities }: { area: Area; entities: HassEntity[] }) {
  const isClimateSensor = (e: HassEntity) => domainOf(e.entity_id) === 'sensor' && ['temperature', 'humidity'].includes(String(e.attributes.device_class));
  const climate = entities.filter(isClimateSensor);
  const rest = entities.filter((e) => !isClimateSensor(e));
  const lightsOn = entities.filter((e) => domainOf(e.entity_id) === 'light' && e.state === 'on');
  const openEntity = useHa((s) => s.openEntity);

  return (
    <Section
      title={area.name}
      icon={area.icon || 'mdi:texture-box'}
      right={
        <>
          {climate.map((c) => (
            <button key={c.entity_id} onClick={() => openEntity(c.entity_id)} className="flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-sm tabular-nums text-muted ring-1 ring-line hover:text-fg">
              <Icon name={c.attributes.device_class === 'temperature' ? 'mdi:thermometer' : 'mdi:water-percent'} size={16} />
              {numericState(c) != null ? formatNumber(numericState(c)!) : '—'}
              {c.attributes.device_class === 'temperature' ? '°' : '%'}
            </button>
          ))}
          {lightsOn.length > 0 && (
            <button
              onClick={() => void runService('light', 'turn_off', lightsOn.map((l) => l.entity_id))}
              className="flex items-center gap-1 rounded-full bg-amber-400/12 px-2.5 py-1 text-sm text-amber-400 hover:bg-amber-400/20"
              title={`Apagar las luces de ${area.name}`}
            >
              <Icon name="mdi:lightbulb-off-outline" size={16} />
              <span className="hidden sm:inline">Apagar</span>
            </button>
          )}
        </>
      }
    >
      {rest.length > 0 ? <Grid entities={rest} /> : <p className="text-sm text-faint">Solo sensores de clima en esta habitación.</p>}
    </Section>
  );
}
