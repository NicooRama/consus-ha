/**
 * Tarjetas de Lovelace dibujadas como en Home Assistant: tile (con sus "features"), button y entity.
 * Se usan en los paneles para que se vean igual que en HA; Inicio mantiene las tarjetas propias de la app.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { domainOf, entityIcon, entityName, isActive, isUnavailable, primaryAction, type TapOverride } from '../../ha/domains';
import { tapActionOf, tileTitle, type LCard } from '../../ha/lovelace';
import type { HaClient, HassEntity } from '../../ha/types';
import { defaultFavoriteColors, hsToRgb, isRgb, kelvinToRgb, lightColorCss, rgbToHex, type LightColor } from '../../lib/color';
import { FAN_MODE_LABELS, formatNumber, formatState, modeLabel, SWING_MODE_LABELS, timeAgo } from '../../lib/format';
import { runService, useHa } from '../../store';
import { Icon } from '../Icon';
import { cx, Slider, Spinner, useLongPress } from '../ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

// ---------------------------------------------------------------------------
// Colores por estado (los mismos que usa Home Assistant)
// ---------------------------------------------------------------------------

const NAMED_COLORS: Record<string, string> = {
  primary: 'var(--accent)',
  accent: 'var(--accent)',
  red: '#f44336',
  pink: '#e91e63',
  purple: '#926bc7',
  'deep-purple': '#6e41ab',
  indigo: '#3f51b5',
  blue: '#2196f3',
  'light-blue': '#03a9f4',
  cyan: '#00bcd4',
  teal: '#009688',
  green: '#4caf50',
  'light-green': '#8bc34a',
  lime: '#cddc39',
  yellow: '#ffeb3b',
  amber: '#ffc107',
  orange: '#ff9800',
  'deep-orange': '#ff6f22',
  brown: '#795548',
  'light-grey': '#bdbdbd',
  grey: '#9e9e9e',
  'dark-grey': '#606060',
  'blue-grey': '#607d8b',
  black: '#000000',
  white: '#ffffff',
};

const AMBER = '#ffc107';
const ACTION_BLUE = '#44739e';
/** Entidades sin estado propio: "unknown" es normal (nunca se usaron). */
const STATELESS = new Set(['scene', 'button', 'input_button']);

function lightColor(a: Raw): string {
  if (isRgb(a.rgb_color)) return rgbToHex(a.rgb_color);
  if (Array.isArray(a.hs_color)) return rgbToHex(hsToRgb(a.hs_color[0], a.hs_color[1]));
  if (a.color_temp_kelvin != null) return rgbToHex(kelvinToRgb(a.color_temp_kelvin));
  return AMBER;
}

/** Color del estado activo, o null si la entidad está "apagada" (se dibuja en gris). */
export function haStateColor(e: HassEntity, named?: string): string | null {
  const d = domainOf(e.entity_id);
  const a = e.attributes;
  if (isUnavailable(e) && !STATELESS.has(d)) return null;
  if (named && named !== 'state') {
    if (!isActive(e) && !STATELESS.has(d) && d !== 'sensor') return null;
    return NAMED_COLORS[named] ?? named;
  }
  switch (d) {
    case 'light':
      return e.state === 'on' ? lightColor(a) : null;
    case 'switch':
    case 'input_boolean':
    case 'automation':
    case 'siren':
      return e.state === 'on' ? AMBER : null;
    case 'fan':
      return e.state === 'on' ? '#00bcd4' : null;
    case 'cover':
    case 'valve':
      return isActive(e) ? '#926bc7' : null;
    case 'climate':
      return ({ heat: '#ff8100', cool: '#2b9af9', heat_cool: '#008000', auto: '#008000', dry: '#efbd07', fan_only: '#00bcd4' } as Record<string, string>)[e.state] ?? null;
    case 'media_player':
      return isActive(e) ? '#4e5bf5' : null;
    case 'lock':
      return e.state === 'locked' ? '#43a047' : e.state === 'unlocked' || e.state === 'open' || e.state === 'jammed' ? '#e53935' : null;
    case 'binary_sensor':
      if (e.state !== 'on') return null;
      return ['problem', 'safety', 'smoke', 'moisture', 'gas', 'carbon_monoxide', 'tamper'].includes(String(a.device_class)) ? '#f44336' : AMBER;
    case 'vacuum':
      return e.state === 'cleaning' || e.state === 'returning' ? '#009688' : null;
    case 'scene':
    case 'button':
    case 'input_button':
      return ACTION_BLUE;
    case 'script':
      return e.state === 'on' ? AMBER : ACTION_BLUE;
    case 'timer':
      return e.state === 'active' ? AMBER : null;
    case 'sensor': {
      if (a.device_class !== 'battery') return null;
      const v = Number(e.state);
      if (!Number.isFinite(v)) return null;
      return v >= 70 ? '#4caf50' : v >= 30 ? AMBER : '#f44336';
    }
    default:
      return isActive(e) ? AMBER : null;
  }
}

function stateText(e: HassEntity, card: LCard): string {
  const d = domainOf(e.entity_id);
  const parts = card.state_content == null ? null : ([] as string[]).concat(card.state_content);
  if (parts?.length) {
    return parts
      .map((p) => {
        if (p === 'state') return formatState(e);
        if (p === 'last_changed') return timeAgo(e.last_changed);
        if (p === 'last_updated') return timeAgo(e.last_updated);
        const v = e.attributes[p];
        if (v == null) return '';
        if (p === 'brightness') return `${Math.round(Number(v) / 2.55)}%`;
        return typeof v === 'number' ? formatNumber(v) : String(v);
      })
      .filter(Boolean)
      .join(' · ');
  }
  if (STATELESS.has(d)) return isUnavailable(e) ? formatState(e) : timeAgo(e.state);
  return formatState(e);
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

const TOGGLE_DOMAINS = new Set(['light', 'switch', 'fan', 'input_boolean', 'automation', 'cover', 'media_player', 'humidifier', 'siren', 'valve']);

function defaultIconTap(e: HassEntity): TapOverride {
  const d = domainOf(e.entity_id);
  if (STATELESS.has(d) || d === 'script') return primaryAction(e) ?? 'more-info';
  if (TOGGLE_DOMAINS.has(d)) return { domain: d, service: 'toggle', label: 'Encender/apagar' };
  if (d === 'group') return { domain: 'homeassistant', service: 'toggle', label: 'Encender/apagar' };
  return 'more-info';
}

function parseAction(card: LCard, key: string): TapOverride | undefined {
  if (!card[key]) return undefined;
  return tapActionOf({ type: card.type, entity: card.entity, tap_action: card[key] });
}

function useRun(entityId: string) {
  const openEntity = useHa((s) => s.openEntity);
  const [busy, setBusy] = useState(false);
  const run = async (t: TapOverride) => {
    if (t === 'none') return;
    if (t === 'more-info') return openEntity(entityId);
    setBusy(true);
    await runService(t.domain, t.service, t.target === undefined ? entityId : t.target, t.data);
    setBusy(false);
  };
  return { run, busy, open: () => openEntity(entityId) };
}

function MissingCard({ id }: { id?: string }) {
  return (
    <div className="ha-card flex h-full min-h-[56px] items-center gap-2 px-3 text-sm text-faint">
      <Icon name="mdi:alert-circle-outline" size={20} />
      <span className="min-w-0 truncate">
        No existe <span className="font-mono">{id ?? '(sin entidad)'}</span>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tile
// ---------------------------------------------------------------------------

export function HaTileCard({ card }: { card: LCard }) {
  const id: string = card.entity;
  const e = useHa((s) => s.entities[id]);
  const reg = useHa((s) => s.registry[id]);
  const { run, busy, open } = useRun(id);
  const longPress = useLongPress(open);
  if (!e) return <MissingCard id={id} />;

  const color = haStateColor(e, card.color);
  const name = card.name || entityName(e, reg);
  const icon = card.icon || entityIcon(e, reg);
  const tap = tapActionOf(card) ?? 'more-info';
  const iconTap = parseAction(card, 'icon_tap_action') ?? defaultIconTap(e);
  const features: Raw[] = Array.isArray(card.features) ? card.features : [];
  const inline = card.features_position === 'inline' && features.length > 0;
  const vertical = !!card.vertical;
  const unavailable = isUnavailable(e) && !STATELESS.has(domainOf(id));
  const title = tileTitle(card);

  return (
    // Toda la tarjeta (título y espacio libre incluidos) responde al toque; los controles de las features no.
    <div
      className="ha-card @container flex h-full cursor-pointer flex-col"
      data-active={color != null}
      data-unavailable={unavailable}
      style={{ '--c': color ?? 'var(--muted)' } as CSSProperties}
      onClick={() => !longPress.consumed() && void run(tap)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        open();
      }}
      {...longPress.handlers}
    >
      {title && <h3 className="truncate px-3 pt-3 text-base font-semibold leading-6">{title}</h3>}
      <div
        role="button"
        tabIndex={0}
        aria-label={`${name}: ${stateText(e, card)}`}
        onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), void run(tap))}
        className={cx(
          'flex min-w-0 cursor-pointer select-none items-center gap-2.5 px-2.5 @max-[140px]:justify-center',
          vertical ? 'min-h-[112px] flex-1 flex-col justify-center py-2 text-center' : 'h-[56px] shrink-0',
        )}
      >
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            void run(iconTap);
          }}
          aria-label={typeof iconTap === 'object' ? iconTap.label : `Detalles de ${name}`}
          className="ha-icon grid h-9 w-9 shrink-0 place-items-center rounded-full transition active:scale-90"
        >
          {busy ? <Spinner size={18} /> : <Icon name={icon} size={22} />}
        </button>
        <div className={cx('min-w-0 @max-[140px]:hidden', vertical ? 'w-full' : 'flex-1')}>
          <div className="truncate text-sm font-medium leading-5">{name}</div>
          {!card.hide_state && <div className="truncate text-xs leading-4 text-muted">{stateText(e, card)}</div>}
        </div>
        {inline && (
          <div className="w-1/2 shrink-0 cursor-default" onClick={(ev) => ev.stopPropagation()} onPointerDown={(ev) => ev.stopPropagation()}>
            <Feature feature={features[0]} entity={e} color={color} />
          </div>
        )}
      </div>
      {!inline && features.length > 0 && (
        <div className="flex cursor-default flex-col gap-3 px-3 pb-3" onClick={(ev) => ev.stopPropagation()} onPointerDown={(ev) => ev.stopPropagation()}>
          {features.map((f, i) => (
            <Feature key={i} feature={f} entity={e} color={color} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

function Feature({ feature, entity: e, color }: { feature: Raw; entity: HassEntity; color: string | null }) {
  const id = e.entity_id;
  const d = domainOf(id);
  const a = e.attributes;
  const c = color ?? 'var(--accent)';
  const call = (service: string, data?: Raw, domain = d) => void runService(domain, service, id, data);

  switch (feature.type) {
    case 'light-brightness': {
      const on = e.state === 'on';
      return (
        <FeatureSlider
          value={on ? Math.max(1, Math.round((a.brightness ?? 255) / 2.55)) : 0}
          min={0}
          max={100}
          color={on ? c : null}
          label="Brillo"
          onCommit={(v) => (v === 0 ? call('turn_off') : call('turn_on', { brightness_pct: v }))}
        />
      );
    }
    case 'light-color-temp': {
      const min = Number(a.min_color_temp_kelvin ?? 2000);
      const max = Number(a.max_color_temp_kelvin ?? 6500);
      const track = `linear-gradient(to right, ${rgbToHex(kelvinToRgb(min))}, ${rgbToHex(kelvinToRgb((min + max) / 2))}, ${rgbToHex(kelvinToRgb(max))})`;
      return (
        <div className="ha-feature">
          <Slider value={a.color_temp_kelvin ?? Math.round((min + max) / 2)} min={min} max={max} step={50} track={track} onCommit={(v) => call('turn_on', { color_temp_kelvin: v })} />
        </div>
      );
    }
    case 'light-color-favorites':
      return <FavoriteColors entity={e} />;
    case 'toggle':
      return <ToggleFeature entity={e} color={c} />;
    case 'cover-open-close':
      return (
        <ButtonRow
          buttons={[
            { icon: 'mdi:arrow-up', label: 'Abrir', onClick: () => call('open_cover'), disabled: e.state === 'open' && a.current_position === 100 },
            { icon: 'mdi:stop', label: 'Detener', onClick: () => call('stop_cover') },
            { icon: 'mdi:arrow-down', label: 'Cerrar', onClick: () => call('close_cover'), disabled: e.state === 'closed' },
          ]}
        />
      );
    case 'cover-position':
      return <FeatureSlider value={Number(a.current_position ?? (e.state === 'open' ? 100 : 0))} min={0} max={100} color={c} label="Posición" onCommit={(v) => call('set_cover_position', { position: v })} />;
    case 'cover-tilt-position':
      return <FeatureSlider value={Number(a.current_tilt_position ?? 0)} min={0} max={100} color={c} label="Inclinación" onCommit={(v) => call('set_cover_tilt_position', { tilt_position: v })} />;
    case 'fan-speed':
      return <FeatureSlider value={e.state === 'on' ? Number(a.percentage ?? 100) : 0} min={0} max={100} color={e.state === 'on' ? c : null} label="Velocidad" onCommit={(v) => call('set_percentage', { percentage: v })} />;
    case 'media-player-volume-slider':
      return <FeatureSlider value={Math.round(Number(a.volume_level ?? 0) * 100)} min={0} max={100} color={c} label="Volumen" onCommit={(v) => call('volume_set', { volume_level: v / 100 })} />;
    case 'vacuum-commands': {
      const cmds: string[] = feature.commands ?? ['start_pause', 'stop', 'return_home'];
      const cleaning = e.state === 'cleaning';
      const map: Record<string, { icon: string; label: string; service: string }> = {
        start_pause: cleaning ? { icon: 'mdi:pause', label: 'Pausar', service: 'pause' } : { icon: 'mdi:play', label: 'Limpiar', service: 'start' },
        stop: { icon: 'mdi:stop', label: 'Detener', service: 'stop' },
        clean_spot: { icon: 'mdi:target-variant', label: 'Limpieza puntual', service: 'clean_spot' },
        locate: { icon: 'mdi:map-marker', label: 'Ubicar', service: 'locate' },
        return_home: { icon: 'mdi:home-import-outline', label: 'Volver a la base', service: 'return_to_base' },
      };
      return <ButtonRow buttons={cmds.filter((k) => map[k]).map((k) => ({ icon: map[k].icon, label: map[k].label, onClick: () => call(map[k].service) }))} />;
    }
    case 'button': {
      const press = primaryAction(e);
      const label = feature.action_name || (d === 'scene' || d === 'script' ? 'Activar' : 'Presionar');
      return (
        <button type="button" className="ha-btn w-full text-sm font-medium" onClick={() => press && void runService(press.domain, press.service, id, press.data)}>
          {label}
        </button>
      );
    }
    case 'target-temperature': {
      const step = Number(a.target_temp_step ?? 0.5);
      const t = Number(a.temperature);
      if (!Number.isFinite(t)) return null;
      const set = (v: number) => call('set_temperature', { temperature: Math.round(v / step) * step });
      return (
        <div className="ha-feature flex items-center gap-2">
          <button type="button" className="ha-btn w-14" aria-label="Bajar" onClick={() => set(t - step)}>
            <Icon name="mdi:minus" size={20} />
          </button>
          <span className="flex-1 text-center text-lg font-semibold tabular-nums">{formatNumber(t)}°</span>
          <button type="button" className="ha-btn w-14" aria-label="Subir" onClick={() => set(t + step)}>
            <Icon name="mdi:plus" size={20} />
          </button>
        </div>
      );
    }
    case 'climate-hvac-modes': {
      const modes: string[] = feature.hvac_modes ?? a.hvac_modes ?? [];
      const icons: Record<string, string> = { off: 'mdi:power', heat: 'mdi:fire', cool: 'mdi:snowflake', auto: 'mdi:thermostat-auto', heat_cool: 'mdi:sun-snowflake-variant', dry: 'mdi:water-percent', fan_only: 'mdi:fan', fan: 'mdi:fan' };
      return <ButtonRow buttons={modes.map((m) => ({ icon: icons[m] ?? 'mdi:thermostat', label: m, active: e.state === m, onClick: () => call('set_hvac_mode', { hvac_mode: m }) }))} color={c} />;
    }
    case 'climate-fan-modes':
    case 'climate-swing-modes': {
      const fan = feature.type === 'climate-fan-modes';
      const modes: string[] = (fan ? (feature.fan_modes ?? a.fan_modes) : (feature.swing_modes ?? a.swing_modes)) ?? [];
      const current = fan ? a.fan_mode : a.swing_mode;
      if (!modes.length) return null;
      return (
        <div className="ha-feature flex gap-2 overflow-hidden">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              disabled={e.state === 'off'}
              onClick={() => call(fan ? 'set_fan_mode' : 'set_swing_mode', fan ? { fan_mode: m } : { swing_mode: m })}
              className={cx('ha-btn min-w-0 flex-1 truncate px-1 text-xs font-medium disabled:opacity-40', current === m && 'text-white')}
              style={current === m ? { background: c } : undefined}
            >
              {modeLabel(fan ? FAN_MODE_LABELS : SWING_MODE_LABELS, m)}
            </button>
          ))}
        </div>
      );
    }
    default:
      return null;
  }
}

function FeatureSlider({ value, min, max, color, label, onCommit }: { value: number; min: number; max: number; color: string | null; label: string; onCommit: (v: number) => void }) {
  const track = color ? `linear-gradient(to right, ${color} 0 var(--pct), color-mix(in srgb, ${color} 22%, transparent) var(--pct) 100%)` : undefined;
  return (
    <div className="ha-feature" aria-label={label}>
      <Slider value={value} min={min} max={max} track={track} fill={color ?? 'var(--surface-3)'} onCommit={onCommit} />
    </div>
  );
}

function ButtonRow({ buttons, color }: { buttons: Array<{ icon: string; label: string; onClick: () => void; disabled?: boolean; active?: boolean }>; color?: string }) {
  return (
    <div className="ha-feature flex gap-3">
      {buttons.map((b) => (
        <button
          key={b.label}
          type="button"
          title={b.label}
          aria-label={b.label}
          disabled={b.disabled}
          onClick={b.onClick}
          className={cx('ha-btn flex-1 disabled:opacity-40', b.active && 'text-white')}
          style={b.active ? { background: color } : undefined}
        >
          <Icon name={b.icon} size={20} />
        </button>
      ))}
    </div>
  );
}

function ToggleFeature({ entity: e, color }: { entity: HassEntity; color: string }) {
  const d = domainOf(e.entity_id);
  const on = isActive(e);
  const reg = useHa((s) => s.registry[e.entity_id]);
  const set = (next: boolean) => {
    if (next === on) return;
    if (d === 'cover') void runService('cover', next ? 'open_cover' : 'close_cover', e.entity_id);
    else void runService(TOGGLE_DOMAINS.has(d) ? d : 'homeassistant', next ? 'turn_on' : 'turn_off', e.entity_id);
  };
  return (
    <div className="ha-feature relative flex rounded-xl bg-surface-3" role="switch" aria-checked={on} aria-label="Encender/apagar">
      <span
        className="absolute inset-y-0 w-1/2 rounded-xl transition-all duration-200"
        style={{ left: on ? '50%' : '0', background: on ? color : 'var(--faint)' }}
      />
      <button type="button" className="relative grid flex-1 place-items-center text-white" onClick={() => set(false)} aria-label="Apagar">
        {!on && <Icon name={entityIcon({ ...e, state: 'off' })} size={20} />}
      </button>
      <button type="button" className="relative grid flex-1 place-items-center text-white" onClick={() => set(true)} aria-label="Encender">
        {on ? <Icon name={entityIcon(e, reg)} size={20} /> : <Icon name="mdi:power" size={18} className="text-muted" />}
      </button>
    </div>
  );
}

const optionsCache = new WeakMap<HaClient, Map<string, Promise<Raw | null>>>();

function useFavoriteColors(e: HassEntity): LightColor[] {
  const client = useHa((s) => s.client);
  const id = e.entity_id;
  const [favorites, setFavorites] = useState<LightColor[] | null>(null);
  useEffect(() => {
    if (!client?.getEntityOptions) return;
    let byId = optionsCache.get(client);
    if (!byId) optionsCache.set(client, (byId = new Map()));
    let p = byId.get(id);
    if (!p) byId.set(id, (p = client.getEntityOptions(id)));
    let alive = true;
    void p.then((o) => alive && setFavorites(Array.isArray(o?.light?.favorite_colors) ? o.light.favorite_colors : null));
    return () => {
      alive = false;
    };
  }, [client, id]);
  return favorites ?? defaultFavoriteColors(e.attributes);
}

function FavoriteColors({ entity: e }: { entity: HassEntity }) {
  const colors = useFavoriteColors(e);
  if (!colors.length) return null;
  // Como en HA: se muestran los que entran en una fila (mínimo ~36px cada uno).
  return (
    <div className="ha-feature grid auto-rows-[42px] gap-x-3 overflow-hidden" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(36px, 1fr))' }}>
      {colors.map((c, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Color favorito ${i + 1}`}
          onClick={() => void runService('light', 'turn_on', e.entity_id, c as Raw)}
          className="h-[42px] min-w-0 rounded-xl border border-line transition active:scale-95"
          style={{ background: lightColorCss(c) }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Button y Entity
// ---------------------------------------------------------------------------

export function HaButtonCard({ card }: { card: LCard }) {
  const id: string | undefined = card.entity;
  const e = useHa((s) => (id ? s.entities[id] : undefined));
  const reg = useHa((s) => (id ? s.registry[id] : undefined));
  const { run, busy, open } = useRun(id ?? '');
  const longPress = useLongPress(() => id && open());
  if (id && !e) return <MissingCard id={id} />;

  const showName = card.show_name !== false;
  const showIcon = card.show_icon !== false;
  const showState = card.show_state === true;
  const d = id ? domainOf(id) : '';
  const color = e && card.state_color !== false ? haStateColor(e, card.color) : null;
  const tap: TapOverride =
    tapActionOf(card) ?? (e && (TOGGLE_DOMAINS.has(d) || STATELESS.has(d) || d === 'script') ? defaultIconTap(e) : id ? 'more-info' : 'none');

  return (
    <button
      type="button"
      onClick={() => !longPress.consumed() && void run(tap)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        if (id) open();
      }}
      {...longPress.handlers}
      className="ha-card @container flex h-full min-h-[56px] w-full flex-col items-center justify-center gap-1 px-2 py-2 text-center"
      style={{ '--c': color ?? 'var(--muted)' } as CSSProperties}
    >
      {showIcon && (
        <span className="grid h-[min(48px,45cqh)] min-h-6 place-items-center [&>svg]:h-full [&>svg]:w-auto" style={{ color: color ?? 'var(--muted)' }}>
          {busy ? <Spinner size={22} /> : <Icon name={card.icon || (e ? entityIcon(e, reg) : 'mdi:gesture-tap-button')} size={32} />}
        </span>
      )}
      {showName && <span className="w-full truncate text-sm font-medium">{card.name || (e ? entityName(e, reg) : '')}</span>}
      {showState && e && <span className="w-full truncate text-xs text-muted">{stateText(e, card)}</span>}
    </button>
  );
}

export function HaEntityCard({ card }: { card: LCard }) {
  const id: string = card.entity;
  const e = useHa((s) => s.entities[id]);
  const reg = useHa((s) => s.registry[id]);
  const openEntity = useHa((s) => s.openEntity);
  if (!e) return <MissingCard id={id} />;
  const color = haStateColor(e, card.color);
  const value: ReactNode = card.attribute ? String(e.attributes[card.attribute] ?? '—') : formatState(e);
  return (
    <button type="button" onClick={() => openEntity(id)} className="ha-card flex h-full w-full flex-col justify-between p-3 text-left">
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-muted">{card.name || entityName(e, reg)}</span>
        <span style={{ color: color ?? 'var(--muted)' }}>
          <Icon name={card.icon || entityIcon(e, reg)} size={22} />
        </span>
      </span>
      <span className="truncate text-2xl font-medium tabular-nums">
        {value}
        {card.unit && <span className="ml-1 text-base text-muted">{card.unit}</span>}
      </span>
    </button>
  );
}
