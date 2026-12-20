import { useEffect, useState } from 'react';
import { domainOf, entityIcon, entityName, isActive, tileColor } from '../../ha/domains';
import type { LCard } from '../../ha/lovelace';
import type { HassEntity } from '../../ha/types';
import { formatNumber, formatState, numericState } from '../../lib/format';
import { runService, useHa } from '../../store';
import { Icon } from '../Icon';
import { History } from '../Sparkline';
import { Tile } from '../Tile';
import { cx, Switch } from '../ui';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Renderiza una tarjeta de Lovelace con los componentes de la app. */
export function LovelaceCard({ card }: { card: LCard }) {
  switch (card.type) {
    case 'tile':
    case 'button':
    case 'entity':
    case 'light':
    case 'thermostat':
    case 'humidifier':
    case 'media-control':
    case 'alarm-panel':
    case 'plant-status':
      return card.entity ? <EntityTile id={card.entity} name={card.name} icon={card.icon} /> : <Unsupported card={card} />;
    case 'entities':
      return <EntitiesCard card={card} />;
    case 'glance':
      return <GlanceCard card={card} />;
    case 'sensor':
      return <SensorCard card={card} />;
    case 'gauge':
      return <GaugeCard card={card} />;
    case 'history-graph':
    case 'statistics-graph':
      return <HistoryCard card={card} />;
    case 'markdown':
      return <MarkdownCard card={card} />;
    case 'heading':
      return <HeadingCard card={card} />;
    case 'horizontal-stack':
      return (
        <div className="grid auto-cols-fr grid-flow-col gap-3">
          {(card.cards ?? []).map((c: LCard, i: number) => (
            <LovelaceCard key={i} card={c} />
          ))}
        </div>
      );
    case 'vertical-stack':
      return (
        <div className="space-y-3">
          {(card.cards ?? []).map((c: LCard, i: number) => (
            <LovelaceCard key={i} card={c} />
          ))}
        </div>
      );
    case 'grid':
      return (
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${card.columns ?? 3}, minmax(0, 1fr))` }}>
          {(card.cards ?? []).map((c: LCard, i: number) => (
            <LovelaceCard key={i} card={c} />
          ))}
        </div>
      );
    case 'conditional':
      return <ConditionalCard card={card} />;
    default:
      return <Unsupported card={card} />;
  }
}

function Frame({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-[22px] border border-line bg-surface p-4', className)}>
      {title && <h3 className="mb-3 font-semibold">{title}</h3>}
      {children}
    </div>
  );
}

function Missing({ id }: { id: string }) {
  return (
    <div className="flex h-[116px] items-center gap-3 rounded-[22px] border border-dashed border-line p-4 text-sm text-faint">
      <Icon name="mdi:alert-circle-outline" size={20} />
      <span className="min-w-0 truncate">No existe <span className="font-mono">{id}</span></span>
    </div>
  );
}

function EntityTile({ id, name, icon }: { id: string; name?: string; icon?: string }) {
  const e = useHa((s) => s.entities[id]);
  const reg = useHa((s) => s.registry[id]);
  if (!e) return <Missing id={id} />;
  return <Tile entity={e} reg={reg} name={name} icon={icon} />;
}

type Row = string | { entity?: string; name?: string; icon?: string; type?: string; label?: string };

function EntitiesCard({ card }: { card: LCard }) {
  return (
    <Frame title={card.title}>
      <div className="-mx-1 space-y-0.5">
        {(card.entities as Row[] | undefined)?.map((row, i) => {
          if (typeof row === 'string') return <EntityRow key={i} id={row} />;
          if (row.entity) return <EntityRow key={i} id={row.entity} name={row.name} icon={row.icon} />;
          if (row.type === 'divider') return <hr key={i} className="mx-1 my-2 border-line" />;
          if (row.type === 'section') return <p key={i} className="mx-1 mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-faint">{row.label}</p>;
          return null;
        })}
      </div>
    </Frame>
  );
}

const TOGGLE_ROW = new Set(['light', 'switch', 'fan', 'input_boolean', 'automation']);

function EntityRow({ id, name, icon }: { id: string; name?: string; icon?: string }) {
  const e = useHa((s) => s.entities[id]);
  const reg = useHa((s) => s.registry[id]);
  const openEntity = useHa((s) => s.openEntity);
  if (!e) return <p className="px-1 py-2 text-sm text-faint">No existe <span className="font-mono">{id}</span></p>;
  const d = domainOf(id);
  const active = isActive(e);
  const run = d === 'scene' || d === 'script' || d === 'button' || d === 'input_button';
  return (
    <div className="flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-surface-2">
      <button onClick={() => openEntity(id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', active ? 'text-[#10131a]' : 'bg-surface-3 text-muted')} style={active ? { background: tileColor(e) } : undefined}>
          <Icon name={icon || entityIcon(e, reg)} size={20} />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">{name || entityName(e, reg)}</span>
      </button>
      {TOGGLE_ROW.has(d) ? (
        <Switch checked={e.state === 'on'} onChange={(c) => void runService(d, c ? 'turn_on' : 'turn_off', id)} label={name || entityName(e, reg)} />
      ) : run ? (
        <button onClick={() => void runService(d, d.endsWith('button') ? 'press' : 'turn_on', id)} className="rounded-full bg-surface-3 px-3 py-1 text-xs font-medium text-accent hover:bg-accent hover:text-accent-fg">
          {d.endsWith('button') ? 'Presionar' : 'Activar'}
        </button>
      ) : (
        <span className="shrink-0 text-sm text-muted tabular-nums">{formatState(e)}</span>
      )}
    </div>
  );
}

function GlanceCard({ card }: { card: LCard }) {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const openEntity = useHa((s) => s.openEntity);
  const rows = ((card.entities as Row[] | undefined) ?? []).map((r) => (typeof r === 'string' ? { entity: r } : r)).filter((r) => r.entity);
  return (
    <Frame title={card.title}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
        {rows.map((r) => {
          const e: HassEntity | undefined = entities[r.entity!];
          const reg = registry[r.entity!];
          return (
            <button key={r.entity} onClick={() => e && openEntity(r.entity!)} className="flex flex-col items-center gap-1 rounded-2xl p-2 text-center hover:bg-surface-2">
              <Icon name={r.icon || (e ? entityIcon(e, reg) : 'mdi:help-circle-outline')} size={26} className={e && isActive(e) ? '' : 'text-muted'} />
              <span className="w-full truncate text-xs text-muted">{r.name || entityName(e, reg, r.entity)}</span>
              <span className="w-full truncate text-sm font-medium tabular-nums">{e ? formatState(e) : '—'}</span>
            </button>
          );
        })}
      </div>
    </Frame>
  );
}

function SensorCard({ card }: { card: LCard }) {
  const e = useHa((s) => s.entities[card.entity]);
  const reg = useHa((s) => s.registry[card.entity]);
  const openEntity = useHa((s) => s.openEntity);
  if (!e) return <Missing id={card.entity} />;
  return (
    <button onClick={() => openEntity(card.entity)} className="block w-full rounded-[22px] border border-line bg-surface p-4 text-left hover:bg-surface-2">
      <span className="flex items-center gap-2 text-sm text-muted">
        <Icon name={card.icon || entityIcon(e, reg)} size={20} />
        {card.name || entityName(e, reg)}
      </span>
      <span className="mt-2 block text-3xl font-semibold tabular-nums">{formatState(e)}</span>
    </button>
  );
}

function GaugeCard({ card }: { card: LCard }) {
  const e = useHa((s) => s.entities[card.entity]);
  const reg = useHa((s) => s.registry[card.entity]);
  const openEntity = useHa((s) => s.openEntity);
  if (!e) return <Missing id={card.entity} />;
  const min = Number(card.min ?? 0);
  const max = Number(card.max ?? 100);
  const v = numericState(e);
  const pct = v == null ? 0 : Math.min(1, Math.max(0, (v - min) / (max - min || 1)));
  const sev = card.severity as { green?: number; yellow?: number; red?: number } | undefined;
  const color =
    v != null && sev
      ? sev.red != null && v >= sev.red
        ? '#f87171'
        : sev.yellow != null && v >= sev.yellow
          ? '#fbbf24'
          : '#34d399'
      : pct > 0.85
        ? '#f87171'
        : pct > 0.6
          ? '#fbbf24'
          : tileColor(e);
  const R = 52;
  const len = Math.PI * R;
  const unit = card.unit ?? e.attributes.unit_of_measurement ?? '';
  return (
    <button onClick={() => openEntity(card.entity)} className="flex w-full flex-col items-center rounded-[22px] border border-line bg-surface p-4 hover:bg-surface-2">
      <svg viewBox="0 0 120 70" className="w-40" aria-hidden>
        <path d="M8 62 A52 52 0 0 1 112 62" fill="none" stroke="var(--surface-3)" strokeWidth="10" strokeLinecap="round" />
        <path d="M8 62 A52 52 0 0 1 112 62" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${len * pct} ${len}`} className="transition-all duration-700" />
      </svg>
      <span className="-mt-7 text-2xl font-semibold tabular-nums">{v == null ? '—' : formatNumber(v)}<span className="text-sm text-muted"> {unit}</span></span>
      <span className="mt-1 text-sm text-muted">{card.name || entityName(e, reg)}</span>
    </button>
  );
}

function HistoryCard({ card }: { card: LCard }) {
  const entities = useHa((s) => s.entities);
  const ids = ((card.entities as Row[] | undefined) ?? []).map((r) => (typeof r === 'string' ? r : r.entity)).filter((x): x is string => !!x).slice(0, 3);
  return (
    <Frame title={card.title}>
      <div className="space-y-3">
        {ids.map((id) =>
          entities[id] ? (
            <div key={id}>
              {ids.length > 1 && <p className="mb-1 text-xs text-muted">{entityName(entities[id])}</p>}
              <History entityId={id} unit={entities[id].attributes.unit_of_measurement} color={tileColor(entities[id])} />
            </div>
          ) : (
            <Missing key={id} id={id} />
          ),
        )}
      </div>
    </Frame>
  );
}

/** Markdown mínimo y seguro (se escapa el HTML antes de dar formato). */
function renderMarkdown(src: string): string {
  const esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc
    .split('\n')
    .map((line) => {
      const inline = line
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/\*(.+?)\*/g, '<i>$1</i>')
        .replace(/`(.+?)`/g, '<code class="rounded bg-surface-3 px-1 font-mono text-xs">$1</code>');
      const h = /^(#{1,3})\s+(.*)$/.exec(inline);
      if (h) return `<p class="${h[1].length === 1 ? 'text-xl' : h[1].length === 2 ? 'text-lg' : 'text-base'} font-semibold mt-1 mb-1">${h[2]}</p>`;
      if (/^[-*]\s+/.test(inline)) return `<p class="pl-4">• ${inline.replace(/^[-*]\s+/, '')}</p>`;
      return inline ? `<p>${inline}</p>` : '<div class="h-2"></div>';
    })
    .join('');
}

function MarkdownCard({ card }: { card: LCard }) {
  const client = useHa((s) => s.client);
  const content = String(card.content ?? '');
  const hasTemplate = /\{\{|\{%/.test(content);
  const [rendered, setRendered] = useState<string | null>(hasTemplate ? null : content);
  useEffect(() => {
    if (!hasTemplate || !client) {
      setRendered(content);
      return;
    }
    return client.renderTemplate(content, (r) => setRendered(r.error ? `⚠️ ${r.error}` : (r.result ?? '')));
  }, [client, content, hasTemplate]);
  return (
    <Frame title={card.title}>
      <div className="space-y-1 text-sm leading-relaxed text-muted [&_b]:text-fg" dangerouslySetInnerHTML={{ __html: renderMarkdown(rendered ?? '…') }} />
    </Frame>
  );
}

function HeadingCard({ card }: { card: LCard }) {
  return (
    <div className="flex items-center gap-2 px-1 pt-1">
      {card.icon && <Icon name={card.icon} size={22} className="text-muted" />}
      <h3 className={cx('font-semibold', card.heading_style === 'subtitle' ? 'text-sm text-muted' : 'text-lg')}>{card.heading}</h3>
    </div>
  );
}

function ConditionalCard({ card }: { card: LCard }) {
  const entities = useHa((s) => s.entities);
  const ok = ((card.conditions as any[]) ?? []).every((c) => {
    const id = c.entity;
    if (!id) return true;
    const state = entities[id]?.state;
    if (c.state != null) return [].concat(c.state).map(String).includes(state);
    if (c.state_not != null) return ![].concat(c.state_not).map(String).includes(state);
    return true;
  });
  return ok && card.card ? <LovelaceCard card={card.card} /> : null;
}

function Unsupported({ card }: { card: LCard }) {
  return (
    <div className="flex min-h-[116px] flex-col justify-center gap-1 rounded-[22px] border border-dashed border-line p-4 text-sm text-faint">
      <span className="flex items-center gap-2">
        <Icon name="mdi:puzzle-outline" size={20} />
        <span className="font-mono">{card.type}</span>
      </span>
      <span className="text-xs">Esta tarjeta se ve solo en Home Assistant.</span>
    </div>
  );
}
