/**
 * Modelo de automatizaciones para el editor visual.
 *
 * Se trabaja con un "borrador" (Draft) de piezas simples (disparadores, condiciones, acciones)
 * que se traduce desde/hacia la configuración de Home Assistant. Todo lo que el editor no entiende
 * se conserva tal cual como pieza "raw", así editar una automatización hecha en HA no rompe nada.
 */
import { formatNumber, formatState, HVAC_LABELS, parseDuration } from '../lib/format';
import { domainOf, entityName, isPresence } from './domains';
import type { EntityRegistryEntry, HassEntities, HassEntity } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Raw = Record<string, any>;

export interface AutomationConfig {
  id?: string;
  alias?: string;
  description?: string;
  mode?: string;
  [key: string]: unknown;
}

export type Mode = 'single' | 'restart' | 'queued' | 'parallel';

export type TriggerItem = { uid: string } & (
  | { kind: 'state'; entity_id: string; to?: string | null; from?: string | null; for?: number }
  | { kind: 'numeric'; entity_id: string; above?: number; below?: number; for?: number }
  | { kind: 'time'; at: string }
  | { kind: 'sun'; event: 'sunrise' | 'sunset'; offset: number }
  | { kind: 'raw'; raw: Raw }
);

export type ConditionItem = { uid: string } & (
  | { kind: 'state'; entity_id: string; state: string }
  | { kind: 'numeric'; entity_id: string; above?: number; below?: number }
  | { kind: 'time'; after?: string; before?: string; weekday: string[] }
  | { kind: 'sun'; when: 'night' | 'day' }
  | { kind: 'raw'; raw: Raw }
);

export type ActionItem = { uid: string } & (
  | { kind: 'service'; service: string; entity_ids: string[]; data: Raw }
  | { kind: 'delay'; seconds: number }
  | { kind: 'notify'; service: string; title: string; message: string }
  | { kind: 'raw'; raw: Raw }
);

export interface Draft {
  id?: string;
  alias: string;
  description: string;
  mode: Mode;
  triggers: TriggerItem[];
  conditions: ConditionItem[];
  actions: ActionItem[];
  /** Claves de la config original que el editor no maneja (variables, max, trace…). */
  extra: Raw;
}

let seq = 0;
export const uid = () => `i${++seq}`;

export function emptyDraft(): Draft {
  return { alias: '', description: '', mode: 'single', triggers: [], conditions: [], actions: [], extra: {} };
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const arr = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);

export function durationToSeconds(d: unknown): number | undefined {
  if (d == null) return undefined;
  if (typeof d === 'number') return d;
  if (typeof d === 'string') return parseDuration(d);
  if (typeof d === 'object') {
    const o = d as Raw;
    return (o.days ?? 0) * 86400 + (o.hours ?? 0) * 3600 + (o.minutes ?? 0) * 60 + (o.seconds ?? 0) + (o.milliseconds ?? 0) / 1000;
  }
  return undefined;
}

export function secondsToDuration(total: number): string {
  const s = Math.max(0, Math.round(total));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function humanDuration(total: number): string {
  const s = Math.round(total);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  return [h && `${h} h`, m && `${m} min`, rest && `${rest} s`].filter(Boolean).join(' ');
}

const hhmm = (t: string | undefined) => (t ? t.slice(0, 5) : undefined);
const toTime = (t: string) => (t.length === 5 ? `${t}:00` : t);
const onlyKeys = (o: Raw, allowed: string[]) => Object.keys(o).every((k) => allowed.includes(k));

// ---------------------------------------------------------------------------
// Config de HA → borrador
// ---------------------------------------------------------------------------

function parseTrigger(raw: Raw): TriggerItem {
  const platform = raw.trigger ?? raw.platform;
  const ents = arr(raw.entity_id);
  const base = ['trigger', 'platform', 'entity_id', 'id', 'enabled'];
  if (platform === 'state' && ents.length === 1 && onlyKeys(raw, [...base, 'to', 'from', 'for']) && !Array.isArray(raw.to) && !Array.isArray(raw.from)) {
    return {
      uid: uid(),
      kind: 'state',
      entity_id: ents[0],
      ...('to' in raw ? { to: raw.to == null ? null : String(raw.to) } : {}),
      ...('from' in raw ? { from: raw.from == null ? null : String(raw.from) } : {}),
      ...(raw.for != null ? { for: durationToSeconds(raw.for) } : {}),
    };
  }
  if (platform === 'numeric_state' && ents.length === 1 && onlyKeys(raw, [...base, 'above', 'below', 'for']) && [raw.above, raw.below].every((v) => v == null || typeof v === 'number')) {
    return { uid: uid(), kind: 'numeric', entity_id: ents[0], above: raw.above, below: raw.below, ...(raw.for != null ? { for: durationToSeconds(raw.for) } : {}) };
  }
  if (platform === 'time' && typeof raw.at === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(raw.at) && onlyKeys(raw, ['trigger', 'platform', 'at', 'id', 'enabled'])) {
    return { uid: uid(), kind: 'time', at: raw.at.padStart(raw.at.length === 4 ? 5 : raw.at.length, '0').slice(0, 5) };
  }
  if (platform === 'sun' && (raw.event === 'sunrise' || raw.event === 'sunset') && onlyKeys(raw, ['trigger', 'platform', 'event', 'offset', 'id', 'enabled'])) {
    const off = typeof raw.offset === 'string' ? (raw.offset.startsWith('-') ? -1 : 1) * parseDuration(raw.offset.replace(/^[-+]/, '')) : Number(raw.offset ?? 0);
    return { uid: uid(), kind: 'sun', event: raw.event, offset: Math.round(off / 60) };
  }
  return { uid: uid(), kind: 'raw', raw };
}

function parseCondition(raw: Raw): ConditionItem {
  const c = raw.condition;
  const ents = arr(raw.entity_id);
  if (c === 'state' && ents.length === 1 && onlyKeys(raw, ['condition', 'entity_id', 'state', 'enabled']) && typeof raw.state === 'string') {
    if (ents[0] === 'sun.sun' && (raw.state === 'below_horizon' || raw.state === 'above_horizon')) {
      return { uid: uid(), kind: 'sun', when: raw.state === 'below_horizon' ? 'night' : 'day' };
    }
    return { uid: uid(), kind: 'state', entity_id: ents[0], state: raw.state };
  }
  if (c === 'numeric_state' && ents.length === 1 && onlyKeys(raw, ['condition', 'entity_id', 'above', 'below', 'enabled']) && [raw.above, raw.below].every((v) => v == null || typeof v === 'number')) {
    return { uid: uid(), kind: 'numeric', entity_id: ents[0], above: raw.above, below: raw.below };
  }
  if (c === 'time' && onlyKeys(raw, ['condition', 'after', 'before', 'weekday', 'enabled']) && [raw.after, raw.before].every((v) => v == null || /^\d{2}:\d{2}/.test(v))) {
    return { uid: uid(), kind: 'time', after: hhmm(raw.after), before: hhmm(raw.before), weekday: arr(raw.weekday) };
  }
  if (c === 'sun' && onlyKeys(raw, ['condition', 'after', 'before', 'enabled']) && !raw.after_offset && !raw.before_offset) {
    if (raw.after === 'sunset' && raw.before === 'sunrise') return { uid: uid(), kind: 'sun', when: 'night' };
    if (raw.after === 'sunrise' && raw.before === 'sunset') return { uid: uid(), kind: 'sun', when: 'day' };
  }
  return { uid: uid(), kind: 'raw', raw };
}

export function parseAction(raw: Raw): ActionItem {
  const service: string | undefined = raw.action ?? raw.service;
  if (typeof service === 'string' && service.includes('.') && onlyKeys(raw, ['action', 'service', 'target', 'data', 'entity_id', 'enabled', 'metadata'])) {
    const target: Raw = raw.target ?? {};
    const data: Raw = { ...(raw.data ?? {}) };
    if (target.area_id || target.device_id || target.floor_id || target.label_id) return { uid: uid(), kind: 'raw', raw };
    const entity_ids = [...arr(target.entity_id), ...arr(raw.entity_id), ...arr(data.entity_id)].map(String);
    delete data.entity_id;
    if (Object.values(data).some((v) => typeof v === 'string' && v.includes('{{'))) return { uid: uid(), kind: 'raw', raw };
    if ((service.startsWith('notify.') || service === 'persistent_notification.create') && onlyKeys(data, ['message', 'title']) && !entity_ids.length) {
      return { uid: uid(), kind: 'notify', service, title: data.title ?? '', message: data.message ?? '' };
    }
    return { uid: uid(), kind: 'service', service, entity_ids, data };
  }
  if ('delay' in raw && onlyKeys(raw, ['delay', 'enabled'])) {
    const s = durationToSeconds(raw.delay);
    if (s != null) return { uid: uid(), kind: 'delay', seconds: s };
  }
  return { uid: uid(), kind: 'raw', raw };
}

const KNOWN = ['id', 'alias', 'description', 'mode', 'trigger', 'triggers', 'condition', 'conditions', 'action', 'actions'];

export function draftFromConfig(cfg: AutomationConfig): Draft {
  const extra: Raw = {};
  for (const [k, v] of Object.entries(cfg)) if (!KNOWN.includes(k)) extra[k] = v;
  return {
    id: cfg.id,
    alias: cfg.alias ?? '',
    description: cfg.description ?? '',
    mode: (['single', 'restart', 'queued', 'parallel'].includes(cfg.mode ?? '') ? cfg.mode : 'single') as Mode,
    triggers: arr((cfg.triggers ?? cfg.trigger) as Raw[]).map(parseTrigger),
    conditions: arr((cfg.conditions ?? cfg.condition) as Raw[]).map(parseCondition),
    actions: arr((cfg.actions ?? cfg.action) as Raw[]).map(parseAction),
    extra,
  };
}

// ---------------------------------------------------------------------------
// Borrador → config de HA (formato actual: triggers / conditions / actions)
// ---------------------------------------------------------------------------

function serializeTrigger(t: TriggerItem): Raw {
  switch (t.kind) {
    case 'state':
      return {
        trigger: 'state',
        entity_id: t.entity_id,
        ...(t.from !== undefined ? { from: t.from } : {}),
        ...(t.to !== undefined ? { to: t.to } : {}),
        ...(t.for ? { for: secondsToDuration(t.for) } : {}),
      };
    case 'numeric':
      return {
        trigger: 'numeric_state',
        entity_id: t.entity_id,
        ...(t.above != null ? { above: t.above } : {}),
        ...(t.below != null ? { below: t.below } : {}),
        ...(t.for ? { for: secondsToDuration(t.for) } : {}),
      };
    case 'time':
      return { trigger: 'time', at: toTime(t.at) };
    case 'sun':
      return { trigger: 'sun', event: t.event, ...(t.offset ? { offset: `${t.offset < 0 ? '-' : ''}${secondsToDuration(Math.abs(t.offset) * 60)}` } : {}) };
    case 'raw':
      return t.raw;
  }
}

function serializeCondition(c: ConditionItem): Raw {
  switch (c.kind) {
    case 'state':
      return { condition: 'state', entity_id: c.entity_id, state: c.state };
    case 'numeric':
      return { condition: 'numeric_state', entity_id: c.entity_id, ...(c.above != null ? { above: c.above } : {}), ...(c.below != null ? { below: c.below } : {}) };
    case 'time':
      return {
        condition: 'time',
        ...(c.after ? { after: toTime(c.after) } : {}),
        ...(c.before ? { before: toTime(c.before) } : {}),
        ...(c.weekday.length && c.weekday.length < 7 ? { weekday: c.weekday } : {}),
      };
    case 'sun':
      return c.when === 'night' ? { condition: 'sun', after: 'sunset', before: 'sunrise' } : { condition: 'sun', after: 'sunrise', before: 'sunset' };
    case 'raw':
      return c.raw;
  }
}

export function serializeAction(a: ActionItem): Raw {
  switch (a.kind) {
    case 'service': {
      const data = Object.fromEntries(Object.entries(a.data).filter(([, v]) => v !== '' && v != null));
      return {
        action: a.service,
        ...(a.entity_ids.length ? { target: { entity_id: a.entity_ids.length === 1 ? a.entity_ids[0] : a.entity_ids } } : {}),
        ...(Object.keys(data).length ? { data } : {}),
      };
    }
    case 'delay':
      return { delay: secondsToDuration(a.seconds) };
    case 'notify':
      return { action: a.service, data: { message: a.message, ...(a.title ? { title: a.title } : {}) } };
    case 'raw':
      return a.raw;
  }
}

export function configFromDraft(d: Draft): AutomationConfig {
  return {
    ...d.extra,
    ...(d.id ? { id: d.id } : {}),
    alias: d.alias.trim(),
    description: d.description.trim(),
    mode: d.mode,
    triggers: d.triggers.map(serializeTrigger),
    conditions: d.conditions.map(serializeCondition),
    actions: d.actions.map(serializeAction),
  };
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

export function itemProblem(item: TriggerItem | ConditionItem | ActionItem): string | null {
  switch (item.kind) {
    case 'state':
    case 'numeric':
      if (!item.entity_id) return 'Elegí una entidad';
      if (item.kind === 'numeric' && item.above == null && item.below == null) return 'Poné un valor';
      if ('state' in item && !item.state) return 'Elegí un estado';
      return null;
    case 'service':
      return item.service.startsWith('scene.') || item.service.startsWith('script.') || item.entity_ids.length ? null : 'Elegí qué controlar';
    case 'notify':
      return item.message.trim() ? null : 'Escribí el mensaje';
    case 'time':
      return 'at' in item && !item.at ? 'Elegí la hora' : null;
    default:
      return null;
  }
}

export function draftProblems(d: Draft): string[] {
  const out: string[] = [];
  if (!d.alias.trim()) out.push('Ponele un nombre.');
  if (!d.triggers.length) out.push('Agregá al menos un disparador en "Cuando…".');
  if (!d.actions.length) out.push('Agregá al menos una acción en "Entonces…".');
  if ([...d.triggers, ...d.conditions, ...d.actions].some((i) => itemProblem(i))) out.push('Hay pasos incompletos (marcados en rojo).');
  return out;
}

// ---------------------------------------------------------------------------
// Opciones para los formularios
// ---------------------------------------------------------------------------

export interface Choice {
  value: string;
  label: string;
}

/** Estados posibles de una entidad, con su etiqueta en español. */
export function stateChoices(e: HassEntity | undefined): Choice[] | null {
  if (!e) return null;
  const d = domainOf(e.entity_id);
  const label = (s: string) => stateLabel(e, s);
  const list = (states: string[]) => states.map((s) => ({ value: s, label: label(s) }));
  switch (d) {
    case 'light':
    case 'switch':
    case 'fan':
    case 'input_boolean':
    case 'automation':
    case 'binary_sensor':
    case 'script':
      return list(['on', 'off']);
    case 'cover':
      return list(['open', 'closed', 'opening', 'closing']);
    case 'lock':
      return list(['locked', 'unlocked']);
    case 'media_player':
      return list(['playing', 'paused', 'idle', 'off']);
    case 'climate':
      return list((e.attributes.hvac_modes as string[] | undefined) ?? ['off', 'heat', 'cool']);
    case 'person':
    case 'device_tracker':
      return list(['home', 'not_home']);
    case 'input_select':
    case 'select':
      return ((e.attributes.options as string[] | undefined) ?? []).map((o) => ({ value: o, label: o }));
    case 'vacuum':
      return list(['cleaning', 'docked', 'returning', 'idle']);
    case 'timer':
      return list(['active', 'paused', 'idle']);
    case 'sun':
      return list(['above_horizon', 'below_horizon']);
  }
  return null;
}

export const isNumericEntity = (e: HassEntity | undefined) =>
  !!e && (['input_number', 'number', 'counter'].includes(domainOf(e.entity_id)) || (domainOf(e.entity_id) === 'sensor' && e.state !== '' && Number.isFinite(Number(e.state))));

/** Etiqueta de un estado concreto ("on" de un sensor de puerta → "Abierta"). */
export function stateLabel(e: HassEntity | undefined, state: string): string {
  if (!e) return state;
  const d = domainOf(e.entity_id);
  if (d === 'climate') return HVAC_LABELS[state] ?? state;
  if (d === 'timer') return ({ active: 'En marcha', paused: 'En pausa', idle: 'Detenido' } as Record<string, string>)[state] ?? state;
  if (d === 'script') return state === 'on' ? 'Ejecutando' : 'Detenido';
  const neutral = { ...e.attributes, brightness: undefined, percentage: undefined, current_position: undefined, media_title: undefined };
  return formatState({ ...e, state, attributes: neutral } as HassEntity);
}

export interface ActionParam {
  key: string;
  label: string;
  kind: 'percent' | 'number' | 'select' | 'text';
  min?: number;
  max?: number;
  step?: number;
  optional?: boolean;
  options?: (entities: HassEntity[]) => Choice[];
}

export interface ActionOption {
  service: string;
  label: string;
  icon: string;
  params?: ActionParam[];
}

const ON_OFF = (d: string): ActionOption[] => [
  { service: `${d}.turn_on`, label: 'Encender', icon: 'mdi:power' },
  { service: `${d}.turn_off`, label: 'Apagar', icon: 'mdi:power-off' },
  { service: `${d}.toggle`, label: 'Alternar', icon: 'mdi:swap-horizontal' },
];

const ACTIONS: Record<string, ActionOption[]> = {
  light: [
    { service: 'light.turn_on', label: 'Encender', icon: 'mdi:lightbulb-on', params: [{ key: 'brightness_pct', label: 'Brillo', kind: 'percent', min: 1, max: 100, optional: true }] },
    { service: 'light.turn_off', label: 'Apagar', icon: 'mdi:lightbulb-off-outline' },
    { service: 'light.toggle', label: 'Alternar', icon: 'mdi:swap-horizontal' },
  ],
  switch: ON_OFF('switch'),
  input_boolean: ON_OFF('input_boolean'),
  automation: [
    { service: 'automation.turn_on', label: 'Activar', icon: 'mdi:robot' },
    { service: 'automation.turn_off', label: 'Desactivar', icon: 'mdi:robot-off' },
    { service: 'automation.trigger', label: 'Ejecutar', icon: 'mdi:play' },
  ],
  fan: [
    ...ON_OFF('fan'),
    { service: 'fan.set_percentage', label: 'Velocidad', icon: 'mdi:fan', params: [{ key: 'percentage', label: 'Velocidad', kind: 'percent', min: 0, max: 100 }] },
  ],
  cover: [
    { service: 'cover.open_cover', label: 'Abrir', icon: 'mdi:arrow-up' },
    { service: 'cover.close_cover', label: 'Cerrar', icon: 'mdi:arrow-down' },
    { service: 'cover.set_cover_position', label: 'Posición', icon: 'mdi:window-shutter-open', params: [{ key: 'position', label: 'Apertura', kind: 'percent', min: 0, max: 100 }] },
  ],
  climate: [
    {
      service: 'climate.set_hvac_mode',
      label: 'Cambiar modo',
      icon: 'mdi:thermostat',
      params: [
        {
          key: 'hvac_mode',
          label: 'Modo',
          kind: 'select',
          options: (es) => [...new Set(es.flatMap((e) => (e.attributes.hvac_modes as string[] | undefined) ?? ['off', 'heat', 'cool']))].map((m) => ({ value: m, label: HVAC_LABELS[m] ?? m })),
        },
      ],
    },
    { service: 'climate.set_temperature', label: 'Fijar temperatura', icon: 'mdi:thermometer', params: [{ key: 'temperature', label: 'Temperatura (°)', kind: 'number', min: 5, max: 35, step: 0.5 }] },
    { service: 'climate.turn_off', label: 'Apagar', icon: 'mdi:power-off' },
  ],
  lock: [
    { service: 'lock.lock', label: 'Cerrar con llave', icon: 'mdi:lock' },
    { service: 'lock.unlock', label: 'Abrir', icon: 'mdi:lock-open-variant' },
  ],
  media_player: [
    ...ON_OFF('media_player'),
    { service: 'media_player.media_play', label: 'Reproducir', icon: 'mdi:play' },
    { service: 'media_player.media_pause', label: 'Pausar', icon: 'mdi:pause' },
    { service: 'media_player.volume_set', label: 'Volumen', icon: 'mdi:volume-high', params: [{ key: 'volume_level', label: 'Volumen (0 a 1)', kind: 'number', min: 0, max: 1, step: 0.05 }] },
  ],
  scene: [{ service: 'scene.turn_on', label: 'Activar', icon: 'mdi:palette' }],
  script: [{ service: 'script.turn_on', label: 'Ejecutar', icon: 'mdi:play' }],
  vacuum: [
    { service: 'vacuum.start', label: 'Empezar a limpiar', icon: 'mdi:play' },
    { service: 'vacuum.return_to_base', label: 'Volver a la base', icon: 'mdi:home-import-outline' },
  ],
  input_select: [
    {
      service: 'input_select.select_option',
      label: 'Elegir opción',
      icon: 'mdi:format-list-bulleted',
      params: [{ key: 'option', label: 'Opción', kind: 'select', options: (es) => [...new Set(es.flatMap((e) => (e.attributes.options as string[] | undefined) ?? []))].map((o) => ({ value: o, label: o })) }],
    },
  ],
  input_number: [{ service: 'input_number.set_value', label: 'Fijar valor', icon: 'mdi:ray-vertex', params: [{ key: 'value', label: 'Valor', kind: 'number' }] }],
  input_text: [{ service: 'input_text.set_value', label: 'Fijar texto', icon: 'mdi:form-textbox', params: [{ key: 'value', label: 'Texto', kind: 'text' }] }],
  input_button: [{ service: 'input_button.press', label: 'Presionar', icon: 'mdi:gesture-tap' }],
  button: [{ service: 'button.press', label: 'Presionar', icon: 'mdi:gesture-tap' }],
  counter: [
    { service: 'counter.increment', label: 'Sumar', icon: 'mdi:plus' },
    { service: 'counter.decrement', label: 'Restar', icon: 'mdi:minus' },
    { service: 'counter.reset', label: 'Reiniciar', icon: 'mdi:restore' },
  ],
  timer: [
    { service: 'timer.start', label: 'Iniciar', icon: 'mdi:play' },
    { service: 'timer.pause', label: 'Pausar', icon: 'mdi:pause' },
    { service: 'timer.cancel', label: 'Cancelar', icon: 'mdi:stop' },
  ],
};

/** Dominios que se pueden controlar desde una acción. */
export const CONTROLLABLE_DOMAINS = Object.keys(ACTIONS);

export function actionOptions(domains: string[]): ActionOption[] {
  const set = [...new Set(domains)];
  if (set.length === 0) return [];
  if (set.length === 1) return ACTIONS[set[0]] ?? ON_OFF('homeassistant');
  return [
    { service: 'homeassistant.turn_on', label: 'Encender', icon: 'mdi:power' },
    { service: 'homeassistant.turn_off', label: 'Apagar', icon: 'mdi:power-off' },
    { service: 'homeassistant.toggle', label: 'Alternar', icon: 'mdi:swap-horizontal' },
  ];
}

function findOption(service: string): ActionOption | undefined {
  for (const list of Object.values(ACTIONS)) {
    const o = list.find((x) => x.service === service);
    if (o) return o;
  }
  return actionOptions(['a', 'b']).find((x) => x.service === service);
}

export const WEEKDAYS: Choice[] = [
  { value: 'mon', label: 'Lun' },
  { value: 'tue', label: 'Mar' },
  { value: 'wed', label: 'Mié' },
  { value: 'thu', label: 'Jue' },
  { value: 'fri', label: 'Vie' },
  { value: 'sat', label: 'Sáb' },
  { value: 'sun', label: 'Dom' },
];

// ---------------------------------------------------------------------------
// Descripción en lenguaje natural
// ---------------------------------------------------------------------------

/** Fragmento de una frase: `b` = resaltado (nombre de entidad o valor). */
export type Part = { t: string; b?: boolean };

export interface Ctx {
  entities: HassEntities;
  registry: Record<string, EntityRegistryEntry>;
}

const P = (t: string, b = false): Part => ({ t, b });

function nameOf(ctx: Ctx, id: string) {
  return id ? entityName(ctx.entities[id], ctx.registry[id], id) : '…';
}

function joinNames(ctx: Ctx, ids: string[]): Part[] {
  if (!ids.length) return [P('…', true)];
  const names = ids.map((id) => nameOf(ctx, id));
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} más`] : names;
  return shown.flatMap((n, i) => [...(i ? [P(i === shown.length - 1 ? ' y ' : ', ')] : []), P(n, true)]);
}

function unitOf(ctx: Ctx, id: string) {
  const u = ctx.entities[id]?.attributes.unit_of_measurement;
  return u ? (String(u).startsWith('°') || u === '%' ? u : ` ${u}`) : '';
}

function numRange(ctx: Ctx, id: string, above?: number, below?: number): Part[] {
  const u = unitOf(ctx, id);
  if (above != null && below != null) return [P(' esté entre '), P(`${formatNumber(above, 2)}${u}`, true), P(' y '), P(`${formatNumber(below, 2)}${u}`, true)];
  if (above != null) return [P(' supere '), P(`${formatNumber(above, 2)}${u}`, true)];
  return [P(' baje de '), P(`${formatNumber(below ?? 0, 2)}${u}`, true)];
}

export function describeTrigger(t: TriggerItem, ctx: Ctx): Part[] {
  switch (t.kind) {
    case 'state': {
      const e = ctx.entities[t.entity_id];
      const out: Part[] = [P('Cuando '), P(nameOf(ctx, t.entity_id), true)];
      if (t.from != null && t.to != null) out.push(P(' pase de '), P(stateLabel(e, t.from), true), P(' a '), P(stateLabel(e, t.to), true));
      else if (t.to != null) out.push(P(' cambie a '), P(stateLabel(e, t.to), true));
      else if (t.from != null) out.push(P(' deje de estar en '), P(stateLabel(e, t.from), true));
      else out.push(P(' cambie de estado'));
      if (t.for) out.push(P(' durante '), P(humanDuration(t.for), true));
      return out;
    }
    case 'numeric':
      return [P('Cuando '), P(nameOf(ctx, t.entity_id), true), ...numRange(ctx, t.entity_id, t.above, t.below), ...(t.for ? [P(' durante '), P(humanDuration(t.for), true)] : [])];
    case 'time':
      return [P('Todos los días a las '), P(t.at || '…', true)];
    case 'sun': {
      const ev = t.event === 'sunrise' ? 'amanecer' : 'atardecer';
      if (!t.offset) return [P('Al '), P(ev, true)];
      return [P(humanDuration(Math.abs(t.offset) * 60), true), P(t.offset < 0 ? ' antes del ' : ' después del '), P(ev, true)];
    }
    case 'raw':
      return [P('Disparador avanzado: '), P(String(t.raw.trigger ?? t.raw.platform ?? '?'), true)];
  }
}

export function describeCondition(c: ConditionItem, ctx: Ctx): Part[] {
  switch (c.kind) {
    case 'state':
      return [P(nameOf(ctx, c.entity_id), true), P(' está en '), P(c.state ? stateLabel(ctx.entities[c.entity_id], c.state) : '…', true)];
    case 'numeric': {
      const u = unitOf(ctx, c.entity_id);
      const range =
        c.above != null && c.below != null
          ? [P(' está entre '), P(`${formatNumber(c.above, 2)}${u}`, true), P(' y '), P(`${formatNumber(c.below, 2)}${u}`, true)]
          : c.above != null
            ? [P(' es mayor que '), P(`${formatNumber(c.above, 2)}${u}`, true)]
            : [P(' es menor que '), P(`${formatNumber(c.below ?? 0, 2)}${u}`, true)];
      return [P(nameOf(ctx, c.entity_id), true), ...range];
    }
    case 'time': {
      const out: Part[] = [];
      if (c.after && c.before) out.push(P('Es entre las '), P(c.after, true), P(' y las '), P(c.before, true));
      else if (c.after) out.push(P('Es después de las '), P(c.after, true));
      else if (c.before) out.push(P('Es antes de las '), P(c.before, true));
      const days = c.weekday.length && c.weekday.length < 7 ? WEEKDAYS.filter((w) => c.weekday.includes(w.value)).map((w) => w.label.toLowerCase()) : [];
      if (days.length) out.push(P(out.length ? ', los ' : 'Es '), P(days.join(', '), true));
      return out.length ? out : [P('Cualquier momento')];
    }
    case 'sun':
      return [P('Es de '), P(c.when === 'night' ? 'noche' : 'día', true)];
    case 'raw':
      return [P('Condición avanzada: '), P(String(c.raw.condition ?? '?'), true)];
  }
}

export function describeAction(a: ActionItem, ctx: Ctx): Part[] {
  switch (a.kind) {
    case 'service': {
      const opt = findOption(a.service);
      const out: Part[] = [P(opt?.label ?? a.service)];
      if (a.entity_ids.length) out.push(P(' '), ...joinNames(ctx, a.entity_ids));
      const d = a.data;
      if (d.brightness_pct != null) out.push(P(' al '), P(`${d.brightness_pct} %`, true));
      if (d.position != null) out.push(P(' al '), P(`${d.position} %`, true));
      if (d.percentage != null) out.push(P(' al '), P(`${d.percentage} %`, true));
      if (d.temperature != null) out.push(P(' a '), P(`${formatNumber(Number(d.temperature))}°`, true));
      if (d.hvac_mode != null) out.push(P(' en modo '), P(HVAC_LABELS[d.hvac_mode] ?? d.hvac_mode, true));
      if (d.option != null) out.push(P(' a '), P(String(d.option), true));
      if (d.value != null) out.push(P(' a '), P(String(d.value), true));
      if (d.volume_level != null) out.push(P(' al '), P(`${Math.round(Number(d.volume_level) * 100)} %`, true));
      return out;
    }
    case 'delay':
      return [P('Esperar '), P(humanDuration(a.seconds), true)];
    case 'notify':
      return [P(a.service === 'persistent_notification.create' ? 'Avisar en Home Assistant: ' : `Notificar a ${a.service.replace('notify.', '').replace(/_/g, ' ')}: `), P(a.message ? `«${a.message}»` : '…', true)];
    case 'raw': {
      const k = Object.keys(a.raw)[0] ?? '?';
      return [P('Paso avanzado: '), P(String(a.raw.action ?? a.raw.service ?? k), true)];
    }
  }
}

export const partsToText = (parts: Part[]) => parts.map((p) => p.t).join('');

export function summarize(d: Draft, ctx: Ctx): string {
  const triggers = d.triggers.map((t) => partsToText(describeTrigger(t, ctx)));
  const conds = d.conditions.map((c) => partsToText(describeCondition(c, ctx)).replace(/^./, (m) => m.toLowerCase()));
  const acts = d.actions.map((a) => partsToText(describeAction(a, ctx)).replace(/^./, (m) => m.toLowerCase()));
  return [
    triggers.length ? triggers.join(', o ') : 'Cuando…',
    conds.length ? `, si ${conds.join(' y ')}` : '',
    acts.length ? `: ${acts.join(', luego ')}.` : ': …',
  ].join('');
}

// ---------------------------------------------------------------------------
// Recetas
// ---------------------------------------------------------------------------

export interface Recipe {
  id: string;
  title: string;
  description: string;
  icon: string;
  build: (ctx: Ctx & { areaOf: (id: string) => string | null }) => Draft;
}

function pick(ctx: Ctx, test: (e: HassEntity) => boolean): HassEntity | undefined {
  return Object.values(ctx.entities).find(test);
}

const dc = (e: HassEntity) => e.attributes.device_class as string | undefined;
const draft = (alias: string, p: Partial<Draft>): Draft => ({ ...emptyDraft(), alias, ...p });

export const RECIPES: Recipe[] = [
  {
    id: 'motion-lights',
    title: 'Luces con movimiento',
    description: 'Prende las luces al detectar movimiento de noche y las apaga sola.',
    icon: 'mdi:motion-sensor',
    build: (ctx) => {
      const sensor = pick(ctx, (e) => isPresence(e));
      const area = sensor ? ctx.areaOf(sensor.entity_id) : null;
      const lights = Object.values(ctx.entities).filter((e) => domainOf(e.entity_id) === 'light' && (!area || ctx.areaOf(e.entity_id) === area)).slice(0, 2).map((e) => e.entity_id);
      return draft('Luces con movimiento', {
        mode: 'restart',
        triggers: [{ uid: uid(), kind: 'state', entity_id: sensor?.entity_id ?? '', to: 'on' }],
        conditions: [{ uid: uid(), kind: 'sun', when: 'night' }],
        actions: [
          { uid: uid(), kind: 'service', service: 'light.turn_on', entity_ids: lights, data: { brightness_pct: 60 } },
          { uid: uid(), kind: 'delay', seconds: 300 },
          { uid: uid(), kind: 'service', service: 'light.turn_off', entity_ids: lights, data: {} },
        ],
      });
    },
  },
  {
    id: 'door-open-alert',
    title: 'Aviso de puerta abierta',
    description: 'Te avisa si una puerta o ventana queda abierta más de 5 minutos.',
    icon: 'mdi:door-open',
    build: (ctx) => {
      const door = pick(ctx, (e) => domainOf(e.entity_id) === 'binary_sensor' && ['door', 'window', 'opening', 'garage_door'].includes(dc(e) ?? ''));
      return draft('Aviso de puerta abierta', {
        triggers: [{ uid: uid(), kind: 'state', entity_id: door?.entity_id ?? '', to: 'on', for: 300 }],
        actions: [{ uid: uid(), kind: 'notify', service: 'persistent_notification.create', title: 'Atención', message: `${door ? entityName(door, ctx.registry[door.entity_id]) : 'La puerta'} quedó abierta` }],
      });
    },
  },
  {
    id: 'morning',
    title: 'Rutina de la mañana',
    description: 'Días de semana a las 7: sube las persianas y prende una luz suave.',
    icon: 'mdi:weather-sunset-up',
    build: (ctx) => {
      const covers = Object.values(ctx.entities).filter((e) => domainOf(e.entity_id) === 'cover' && dc(e) !== 'garage').map((e) => e.entity_id);
      const light = pick(ctx, (e) => domainOf(e.entity_id) === 'light');
      return draft('Rutina de la mañana', {
        triggers: [{ uid: uid(), kind: 'time', at: '07:00' }],
        conditions: [{ uid: uid(), kind: 'time', weekday: ['mon', 'tue', 'wed', 'thu', 'fri'] }],
        actions: [
          { uid: uid(), kind: 'service', service: 'cover.open_cover', entity_ids: covers, data: {} },
          { uid: uid(), kind: 'service', service: 'light.turn_on', entity_ids: light ? [light.entity_id] : [], data: { brightness_pct: 30 } },
        ],
      });
    },
  },
  {
    id: 'leaving',
    title: 'Al salir de casa',
    description: 'Cuando cerrás la puerta con llave, apaga todas las luces.',
    icon: 'mdi:home-export-outline',
    build: (ctx) => {
      const lock = pick(ctx, (e) => domainOf(e.entity_id) === 'lock');
      const lights = Object.values(ctx.entities).filter((e) => domainOf(e.entity_id) === 'light').map((e) => e.entity_id);
      return draft('Al salir de casa', {
        triggers: [{ uid: uid(), kind: 'state', entity_id: lock?.entity_id ?? '', to: 'locked' }],
        actions: [{ uid: uid(), kind: 'service', service: 'light.turn_off', entity_ids: lights, data: {} }],
      });
    },
  },
  {
    id: 'too-hot',
    title: 'Si hace calor',
    description: 'Prende el aire en frío cuando la temperatura pasa de 26°.',
    icon: 'mdi:snowflake',
    build: (ctx) => {
      const climate = pick(ctx, (e) => domainOf(e.entity_id) === 'climate' && ((e.attributes.hvac_modes as string[] | undefined) ?? []).includes('cool'));
      const area = climate ? ctx.areaOf(climate.entity_id) : null;
      const sensor =
        pick(ctx, (e) => dc(e) === 'temperature' && domainOf(e.entity_id) === 'sensor' && (!area || ctx.areaOf(e.entity_id) === area)) ??
        pick(ctx, (e) => dc(e) === 'temperature' && domainOf(e.entity_id) === 'sensor');
      return draft('Si hace calor', {
        triggers: [{ uid: uid(), kind: 'numeric', entity_id: sensor?.entity_id ?? '', above: 26, for: 120 }],
        actions: [
          { uid: uid(), kind: 'service', service: 'climate.set_hvac_mode', entity_ids: climate ? [climate.entity_id] : [], data: { hvac_mode: 'cool' } },
          { uid: uid(), kind: 'service', service: 'climate.set_temperature', entity_ids: climate ? [climate.entity_id] : [], data: { temperature: 24 } },
        ],
      });
    },
  },
];

// ---------------------------------------------------------------------------
// YAML (solo para mostrar)
// ---------------------------------------------------------------------------

export function toYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  const scalar = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    const s = String(v);
    if (s === '' || /^[\s]|[\s]$|^[-?:,[\]{}#&*!|>'"%@`]|: | #|^(true|false|null|yes|no|on|off|~|\d[\d.:]*)$/i.test(s)) return JSON.stringify(s);
    return s;
  };
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    return value
      .map((v) => {
        if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) {
          const inner = toYaml(v, indent + 1).replace(/^\s+/, '');
          return `${pad}- ${inner}`;
        }
        return `${pad}- ${v && typeof v === 'object' ? toYaml(v, indent + 1).trim() : scalar(v)}`;
      })
      .join('\n');
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Raw).filter(([, v]) => v !== undefined);
    if (!entries.length) return '{}';
    return entries
      .map(([k, v]) => {
        if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) return `${pad}${k}:\n${toYaml(v, Array.isArray(v) ? indent : indent + 1)}`;
        return `${pad}${k}: ${v && typeof v === 'object' ? (Array.isArray(v) ? '[]' : '{}') : scalar(v)}`;
      })
      .join('\n');
  }
  return pad + scalar(value);
}
