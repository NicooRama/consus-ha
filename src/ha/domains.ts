import type { EntityRegistryEntry, HassEntity } from './types';

export const domainOf = (entityId: string) => entityId.slice(0, entityId.indexOf('.'));

export interface DomainMeta {
  label: string;
  icon: string;
  color: string;
}

const DOMAINS: Record<string, DomainMeta> = {
  light: { label: 'Luces', icon: 'mdi:lightbulb', color: '#f5b544' },
  switch: { label: 'Enchufes', icon: 'mdi:power-socket-eu', color: '#4cc2ff' },
  climate: { label: 'Clima', icon: 'mdi:thermostat', color: '#ff8a4c' },
  cover: { label: 'Persianas', icon: 'mdi:window-shutter', color: '#a78bfa' },
  fan: { label: 'Ventiladores', icon: 'mdi:fan', color: '#2dd4bf' },
  media_player: { label: 'Multimedia', icon: 'mdi:cast', color: '#f472b6' },
  lock: { label: 'Cerraduras', icon: 'mdi:lock', color: '#34d399' },
  vacuum: { label: 'Aspiradoras', icon: 'mdi:robot-vacuum', color: '#2dd4bf' },
  sensor: { label: 'Sensores', icon: 'mdi:eye', color: '#38bdf8' },
  binary_sensor: { label: 'Detectores', icon: 'mdi:radiobox-marked', color: '#fb7185' },
  scene: { label: 'Escenas', icon: 'mdi:palette', color: '#c084fc' },
  script: { label: 'Scripts', icon: 'mdi:script-text', color: '#818cf8' },
  automation: { label: 'Automatizaciones', icon: 'mdi:robot', color: '#60a5fa' },
  input_boolean: { label: 'Interruptores virtuales', icon: 'mdi:toggle-switch', color: '#4cc2ff' },
  input_number: { label: 'Números', icon: 'mdi:ray-vertex', color: '#38bdf8' },
  input_select: { label: 'Listas de opciones', icon: 'mdi:format-list-bulleted', color: '#38bdf8' },
  select: { label: 'Selectores', icon: 'mdi:format-list-bulleted', color: '#38bdf8' },
  input_text: { label: 'Textos', icon: 'mdi:form-textbox', color: '#38bdf8' },
  input_datetime: { label: 'Fechas y horas', icon: 'mdi:calendar-clock', color: '#38bdf8' },
  input_button: { label: 'Botones', icon: 'mdi:gesture-tap-button', color: '#818cf8' },
  button: { label: 'Botones', icon: 'mdi:gesture-tap-button', color: '#818cf8' },
  counter: { label: 'Contadores', icon: 'mdi:counter', color: '#38bdf8' },
  timer: { label: 'Temporizadores', icon: 'mdi:timer-outline', color: '#fbbf24' },
  person: { label: 'Personas', icon: 'mdi:account', color: '#94a3b8' },
  device_tracker: { label: 'Rastreadores', icon: 'mdi:map-marker', color: '#94a3b8' },
  sun: { label: 'Sol', icon: 'mdi:white-balance-sunny', color: '#fbbf24' },
  weather: { label: 'Tiempo', icon: 'mdi:weather-partly-cloudy', color: '#38bdf8' },
  update: { label: 'Actualizaciones', icon: 'mdi:package-up', color: '#94a3b8' },
  zone: { label: 'Zonas', icon: 'mdi:map-marker-radius', color: '#94a3b8' },
  remote: { label: 'Controles remotos', icon: 'mdi:remote', color: '#94a3b8' },
  number: { label: 'Números', icon: 'mdi:ray-vertex', color: '#38bdf8' },
};

export function domainMeta(domain: string): DomainMeta {
  return DOMAINS[domain] ?? { label: domain.replace(/_/g, ' '), icon: 'mdi:shape', color: '#94a3b8' };
}

/** Dominios que se muestran como tarjetas en Inicio. */
export const HOME_DOMAINS = new Set([
  'light', 'switch', 'climate', 'cover', 'fan', 'media_player', 'lock', 'vacuum', 'sensor', 'binary_sensor',
  'input_boolean', 'input_number', 'input_select', 'input_text', 'input_datetime', 'input_button', 'counter', 'timer', 'button', 'select',
]);

const OPENING_CLASSES = new Set(['door', 'window', 'opening', 'garage_door']);
const PRESENCE_CLASSES = new Set(['motion', 'occupancy', 'presence']);

export const isUnavailable = (e: HassEntity) => e.state === 'unavailable' || e.state === 'unknown';

export function isActive(e: HassEntity): boolean {
  const d = domainOf(e.entity_id);
  switch (d) {
    case 'climate':
      return e.state !== 'off' && !isUnavailable(e);
    case 'cover':
      return e.state === 'open' || e.state === 'opening' || e.state === 'closing';
    case 'media_player':
      return e.state === 'playing' || e.state === 'paused' || e.state === 'on';
    case 'lock':
      return e.state === 'unlocked' || e.state === 'open';
    case 'timer':
      return e.state === 'active';
    case 'vacuum':
      return e.state === 'cleaning';
    default:
      return e.state === 'on';
  }
}

export function tileColor(e: HassEntity): string {
  const d = domainOf(e.entity_id);
  if (d === 'climate') {
    if (e.state === 'cool') return '#4ca8ff';
    if (e.state === 'heat' || e.state === 'heat_cool' || e.state === 'auto') return '#ff8a4c';
  }
  if (d === 'light' && e.state === 'on') {
    const hs = e.attributes.hs_color as [number, number] | undefined;
    if (hs && hs[1] > 15) return `hsl(${hs[0]} ${Math.max(55, hs[1])}% 62%)`;
  }
  if (d === 'lock' && e.state !== 'locked') return '#fbbf24';
  return domainMeta(d).color;
}

export function stateIcon(e: HassEntity): string {
  const d = domainOf(e.entity_id);
  const on = isActive(e);
  const dc = e.attributes.device_class as string | undefined;
  switch (d) {
    case 'light':
      return on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline';
    case 'switch':
      if (dc === 'switch') return on ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off';
      return on ? 'mdi:power-plug' : 'mdi:power-plug-off';
    case 'input_boolean':
      return on ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off';
    case 'cover':
      if (dc === 'garage') return on ? 'mdi:garage-open' : 'mdi:garage';
      if (dc === 'curtain') return on ? 'mdi:curtains' : 'mdi:curtains-closed';
      if (dc === 'blind') return on ? 'mdi:blinds-horizontal' : 'mdi:blinds-horizontal-closed';
      if (dc === 'shade') return on ? 'mdi:roller-shade' : 'mdi:roller-shade-closed';
      if (dc === 'awning') return on ? 'mdi:awning-outline' : 'mdi:awning';
      if (dc === 'window') return on ? 'mdi:window-open' : 'mdi:window-closed';
      if (dc === 'door') return on ? 'mdi:door-open' : 'mdi:door-closed';
      if (dc === 'gate') return on ? 'mdi:gate-open' : 'mdi:gate';
      return on ? 'mdi:window-shutter-open' : 'mdi:window-shutter';
    case 'lock':
      return e.state === 'locked' ? 'mdi:lock' : 'mdi:lock-open-variant';
    case 'fan':
      return on ? 'mdi:fan' : 'mdi:fan-off';
    case 'media_player':
      if (dc === 'speaker') return on ? 'mdi:speaker' : 'mdi:speaker-off';
      return on ? 'mdi:television' : 'mdi:television-off';
    case 'climate':
      if (e.state === 'heat') return 'mdi:fire';
      if (e.state === 'cool') return 'mdi:snowflake';
      if (e.state === 'auto' || e.state === 'heat_cool') return 'mdi:thermostat-auto';
      return 'mdi:thermostat';
    case 'timer':
      return on ? 'mdi:timer' : 'mdi:timer-outline';
    case 'binary_sensor':
      if (dc === 'door' || dc === 'garage_door') return on ? 'mdi:door-open' : 'mdi:door-closed';
      if (dc === 'window' || dc === 'opening') return on ? 'mdi:window-open-variant' : 'mdi:window-closed-variant';
      if (dc && PRESENCE_CLASSES.has(dc)) return on ? 'mdi:motion-sensor' : 'mdi:motion-sensor-off';
      if (dc === 'moisture') return on ? 'mdi:water-alert' : 'mdi:water-off';
      if (dc === 'smoke') return on ? 'mdi:smoke-detector-variant-alert' : 'mdi:smoke-detector-variant';
      if (dc === 'battery') return on ? 'mdi:battery-alert' : 'mdi:battery';
      if (dc === 'connectivity') return on ? 'mdi:lan-connect' : 'mdi:lan-disconnect';
      return on ? 'mdi:checkbox-marked-circle' : 'mdi:checkbox-blank-circle-outline';
    case 'sensor':
      switch (dc) {
        case 'temperature': return 'mdi:thermometer';
        case 'humidity': return 'mdi:water-percent';
        case 'power': return 'mdi:flash';
        case 'energy': return 'mdi:lightning-bolt';
        case 'battery': return 'mdi:battery';
        case 'illuminance': return 'mdi:brightness-5';
        case 'pressure': return 'mdi:gauge';
        case 'carbon_dioxide': return 'mdi:molecule-co2';
        case 'voltage': return 'mdi:sine-wave';
        case 'current': return 'mdi:current-ac';
        case 'timestamp': return 'mdi:clock-outline';
      }
  }
  return domainMeta(d).icon;
}

export function entityIcon(e: HassEntity, reg?: EntityRegistryEntry): string {
  return reg?.icon || (e.attributes.icon as string | undefined) || stateIcon(e);
}

export function entityName(e: HassEntity | undefined, reg?: EntityRegistryEntry, entityId?: string): string {
  return reg?.name || (e?.attributes.friendly_name as string | undefined) || reg?.original_name || e?.entity_id || entityId || '';
}

export interface PrimaryAction {
  domain: string;
  service: string;
  data?: Record<string, unknown>;
  /** A quién se aplica. Sin definir = la propia entidad; null = sin target (servicio global). */
  target?: string | string[] | null;
  label: string;
}

/** Lo que hace una tarjeta al tocarla cuando se configuró algo distinto a la acción principal. */
export type TapOverride = PrimaryAction | 'more-info' | 'none';

/** Acción al tocar la tarjeta. null = abre el detalle (p. ej. clima o cerraduras, por seguridad). */
export function primaryAction(e: HassEntity): PrimaryAction | null {
  const d = domainOf(e.entity_id);
  if (isUnavailable(e) && d !== 'scene' && d !== 'script') return null;
  switch (d) {
    case 'light':
    case 'switch':
    case 'fan':
    case 'input_boolean':
    case 'automation':
      return { domain: d, service: 'toggle', label: isActive(e) ? 'Apagar' : 'Encender' };
    case 'media_player':
      if (e.state === 'playing' || e.state === 'paused') return { domain: d, service: 'media_play_pause', label: 'Reproducir/pausar' };
      return { domain: d, service: 'toggle', label: 'Encender/apagar' };
    case 'cover':
      if (e.state === 'opening' || e.state === 'closing') return { domain: d, service: 'stop_cover', label: 'Detener' };
      return e.state === 'closed'
        ? { domain: d, service: 'open_cover', label: 'Abrir' }
        : { domain: d, service: 'close_cover', label: 'Cerrar' };
    case 'scene':
    case 'script':
      return { domain: d, service: 'turn_on', label: 'Activar' };
    case 'input_button':
    case 'button':
      return { domain: d, service: 'press', label: 'Presionar' };
    case 'counter':
      return { domain: d, service: 'increment', label: 'Sumar' };
    case 'timer':
      return e.state === 'active'
        ? { domain: d, service: 'pause', label: 'Pausar' }
        : { domain: d, service: 'start', label: 'Iniciar' };
    case 'vacuum':
      return e.state === 'cleaning'
        ? { domain: d, service: 'return_to_base', label: 'Volver a la base' }
        : { domain: d, service: 'start', label: 'Limpiar' };
    default:
      return null;
  }
}

export const isOpening = (e: HassEntity) =>
  domainOf(e.entity_id) === 'binary_sensor' && OPENING_CLASSES.has(e.attributes.device_class as string);
export const isPresence = (e: HassEntity) =>
  domainOf(e.entity_id) === 'binary_sensor' && PRESENCE_CLASSES.has(e.attributes.device_class as string);

/** Íconos sugeridos al personalizar una entidad, según su dominio. */
const ICON_SUGGESTIONS: Record<string, string[]> = {
  cover: ['mdi:curtains', 'mdi:curtains-closed', 'mdi:roller-shade', 'mdi:roller-shade-closed', 'consus:roller-shade-stop', 'consus:roller-shade-pause', 'consus:roller-shade-channel', 'consus:roller-shade-swap', 'consus:roller-shade-channel-next', 'mdi:blinds', 'mdi:blinds-horizontal', 'mdi:blinds-vertical', 'mdi:window-shutter', 'mdi:window-shutter-open', 'mdi:awning', 'mdi:garage', 'mdi:gate'],
};
export const iconSuggestions = (domain: string): string[] => ICON_SUGGESTIONS[domain] ?? [domainMeta(domain).icon];
