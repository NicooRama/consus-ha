/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Aires acondicionados por infrarrojo (Broadlink).
 *
 * Un control infrarrojo no informa el estado del aire: cada botón manda un código con TODO el estado
 * (modo + ventilador + oscilación + temperatura). Por eso:
 *  - El estado vive en ayudantes de Home Assistant (input_select de modo/ventilador/oscilación e
 *    input_number de temperatura), ocultos.
 *  - Una automatización (mode: restart, con un pequeño debounce) manda el código correcto por
 *    remote.send_command cada vez que cambia alguno. Los códigos y la definición del aire viajan en
 *    sus `variables`, así que funciona aunque esta app esté cerrada y desde cualquier automatización.
 *  - Esta app muestra un `climate.*` virtual armado a partir de esos ayudantes, y traduce los
 *    servicios climate.* que recibe a cambios en los ayudantes.
 *
 * Los códigos salen de la base comunitaria de SmartIR (mismo formato de archivo).
 */
import { slugify } from '../lib/format';
import { domainOf } from './domains';
import type { EntityChanges, EntityRegistryEntry, HaClient, HassEntities, HassEntity, Registries } from './types';

export const IR_PLATFORM = 'consus_ac';
const AUTOMATION_PREFIX = 'consus_ac_';
const SMARTIR_RAW = 'https://raw.githubusercontent.com/smartHomeHub/SmartIR/master';

// ---------------------------------------------------------------------------
// Base de códigos (SmartIR)
// ---------------------------------------------------------------------------

/** Archivo de códigos en formato SmartIR (codes/climate/*.json). */
export interface IrCodeFile {
  manufacturer?: string;
  supportedModels?: string[];
  supportedController?: string;
  commandsEncoding?: string;
  minTemperature: number;
  maxTemperature: number;
  precision?: number;
  operationModes: string[];
  fanModes?: string[];
  swingModes?: string[];
  commands: Record<string, any>;
}

export interface IrModel {
  brand: string;
  code: string;
  /** Archivo real: algunas filas del índice apuntan al archivo de otro código. */
  file: string;
  models: string[];
}

let indexCache: Promise<IrModel[]> | null = null;
const fileCache = new Map<string, Promise<IrCodeFile>>();

/** Índice de aires con control Broadlink, leído de docs/CLIMATE.md de SmartIR. */
export function fetchIrIndex(): Promise<IrModel[]> {
  indexCache ??= fetch(`${SMARTIR_RAW}/docs/CLIMATE.md`)
    .then((r) => {
      if (!r.ok) throw new Error(`No se pudo leer la lista de modelos (HTTP ${r.status})`);
      return r.text();
    })
    .then(parseIndex)
    .catch((e) => {
      indexCache = null;
      throw e;
    });
  return indexCache;
}

function parseIndex(md: string): IrModel[] {
  const out: IrModel[] = [];
  let brand = '';
  for (const line of md.split('\n')) {
    const h = /^#{3,4}\s+(.+?)\s*$/.exec(line);
    if (h) {
      brand = h[1].trim();
      continue;
    }
    const row = /^\|\s*\[(\d+)\]\(\.\.\/codes\/climate\/(\d+)\.json\)\s*\|(.*)\|(.*)\|\s*$/.exec(line);
    if (!row || !brand || !/broadlink/i.test(row[4])) continue;
    const models = row[3]
      .split(/<br\s*\/?>/i)
      .map((m) => m.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    out.push({ brand, code: row[1], file: row[2], models: models.length ? models : ['Modelo sin nombre'] });
  }
  return out;
}

export function fetchIrCodes(file: string): Promise<IrCodeFile> {
  let p = fileCache.get(file);
  if (!p) {
    p = fetch(`${SMARTIR_RAW}/codes/climate/${file}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`No se pudo descargar el archivo de códigos ${file} (HTTP ${r.status})`);
        return r.json();
      })
      .then(checkCodeFile);
    p.catch(() => fileCache.delete(file));
    fileCache.set(file, p);
  }
  return p;
}

/** Valida un archivo de códigos (descargado o subido por el usuario). */
export function checkCodeFile(raw: any): IrCodeFile {
  if (!raw || typeof raw !== 'object' || !raw.commands || !Array.isArray(raw.operationModes)) {
    throw new Error('El archivo no tiene el formato de SmartIR (faltan "commands" u "operationModes").');
  }
  if (raw.supportedController && !/broadlink/i.test(raw.supportedController)) {
    throw new Error(`Este archivo es para ${raw.supportedController}, no para Broadlink.`);
  }
  if (raw.commandsEncoding && !/base64/i.test(raw.commandsEncoding)) {
    throw new Error(`Los códigos están en ${raw.commandsEncoding}; Broadlink necesita Base64.`);
  }
  return raw as IrCodeFile;
}

const isMap = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const firstValue = (o: Record<string, any>) => o[Object.keys(o)[0]];

/** Primer código (string) que haya bajo un nodo. */
export function anyCode(node: unknown): string | null {
  if (typeof node === 'string') return node;
  if (isMap(node)) for (const v of Object.values(node)) {
    const c = anyCode(v);
    if (c) return c;
  }
  return null;
}

/** Todos los códigos (strings) de un árbol de comandos. */
export function allCodes(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  return isMap(node) ? Object.values(node).flatMap(allCodes) : [];
}

/** Segundos que Home Assistant espera a que llegue un código al aprender. */
export const LEARN_TIMEOUT = 20;

/**
 * Aprende (o reaprende: pisa el anterior) un código con remote.learn_command. Home Assistant no avisa
 * si no llegó nada; se nota porque la llamada dura todo el timeout. Devuelve si se aprendió.
 */
export async function learnIrCode(client: HaClient, remote: string, device: string, name: string): Promise<boolean> {
  const t0 = Date.now();
  await client.callService('remote', 'learn_command', { device, command: name, command_type: 'ir', timeout: LEARN_TIMEOUT }, { entity_id: remote });
  return Date.now() - t0 < (LEARN_TIMEOUT - 1.5) * 1000;
}

/** Todos los códigos de un árbol con su recorrido (modo, ventilador, oscilación, temperatura). */
export function codePaths(node: unknown, path: string[] = []): Array<{ path: string[]; code: string }> {
  if (typeof node === 'string') return [{ path, code: node }];
  return isMap(node) ? Object.entries(node).flatMap(([k, v]) => codePaths(v, [...path, k])) : [];
}

/** Datos para remote.send_command según el origen de los códigos. */
export const sendData = (code: string, learned: { device: string } | null | undefined) => (learned ? { device: learned.device, command: code } : { command: `b64:${code}` });

/** Código de un estado concreto (mismo recorrido que hace la automatización en Home Assistant). */
export function codeFor(commands: Record<string, any>, mode: string, keys: string[]): string | null {
  if (mode === 'off') return typeof commands.off === 'string' ? commands.off : null;
  let c = commands[mode];
  for (const k of keys) {
    if (!isMap(c)) break;
    c = k in c ? c[k] : firstValue(c);
  }
  return typeof c === 'string' ? c : null;
}

export interface IrSetup {
  remote: string | null;
  /** Origen del archivo: código de SmartIR o "custom" si lo subió el usuario. */
  source: { code: string; brand: string; models: string[] } | null;
  file: IrCodeFile | null;
  modes: string[];
  fans: string[];
  /** '__control' = la oscilación se elige desde la app; otro valor = queda fija en ese. */
  swing: string | null;
  sensor: string | null;
  humidity: string | null;
  /** Códigos aprendidos del control propio: quedan guardados en el Broadlink de HA bajo este "device". */
  learned: { device: string } | null;
}

export const SWING_CONTROL = '__control';

export const emptySetup = (): IrSetup => ({ remote: null, source: null, file: null, modes: [], fans: [], swing: null, sensor: null, humidity: null, learned: null });

/** Recorta los códigos a lo elegido (modos, velocidades, oscilación fija) para no guardar de más. */
export function trimCommands(file: IrCodeFile, s: Pick<IrSetup, 'modes' | 'fans' | 'swing'>): Record<string, any> {
  const out: Record<string, any> = {};
  if (file.commands.off) out.off = file.commands.off;
  if (file.commands.on) out.on = file.commands.on;
  const hasFans = (file.fanModes?.length ?? 0) > 0;
  const hasSwing = (file.swingModes?.length ?? 0) > 0;
  const fixedSwing = hasSwing && s.swing && s.swing !== SWING_CONTROL ? s.swing : null;
  for (const m of s.modes) {
    let c = file.commands[m];
    if (c == null) continue;
    if (hasFans && isMap(c)) {
      const kept = Object.fromEntries(Object.entries(c).filter(([k]) => s.fans.includes(k)));
      if (Object.keys(kept).length) c = kept;
    }
    if (fixedSwing && isMap(c)) {
      c = Object.fromEntries(Object.entries(c).map(([fan, v]) => [fan, isMap(v) && !Object.keys(v).every((k) => /^\d/.test(k)) ? (v[fixedSwing] ?? firstValue(v)) : v]));
    }
    out[m] = c;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Definición guardada en Home Assistant
// ---------------------------------------------------------------------------

export interface IrClimateDef {
  v: 1;
  name: string;
  /** climate.<slug> en esta app. */
  slug: string;
  remote: string;
  mode: string;
  temp: string;
  fan: string | null;
  swing: string | null;
  sensor: string | null;
  humidity: string | null;
  manufacturer?: string;
  models?: string[];
  device_code?: string;
  /** Si está, los códigos son nombres de comandos aprendidos en ese device del Broadlink (no b64). */
  device?: string | null;
}

/**
 * Plantilla que elige el código según los ayudantes. Recorre modo → ventilador → oscilación →
 * temperatura; si falta una clave usa la primera disponible (p. ej. "seco" sin velocidades).
 */
const CODE_TEMPLATE = [
  "{%- set m = states(ac.mode) -%}",
  "{%- if m == 'off' -%}{{ codes.off | default('') }}",
  "{%- elif m in codes -%}",
  "{%- set t = states(ac.temp) | float(0) -%}",
  "{%- set tk = (t | int) | string if t == (t | int) else t | string -%}",
  "{%- set keys = ([states(ac.fan)] if ac.fan else []) + ([states(ac.swing)] if ac.swing else []) + [tk] -%}",
  "{%- set ns = namespace(c = codes[m]) -%}",
  "{%- for k in keys -%}{%- if ns.c is mapping -%}{%- set ns.c = ns.c[k] if k in ns.c else ns.c[(ns.c | list | first)] -%}{%- endif -%}{%- endfor -%}",
  "{{ ns.c if ns.c is string else '' }}",
  "{%- endif -%}",
].join('');

export function buildAutomation(configId: string, def: IrClimateDef, codes: Record<string, any>) {
  const watched = [def.mode, def.temp, def.fan, def.swing].filter(Boolean) as string[];
  // Códigos de SmartIR: se mandan en crudo (b64:…). Aprendidos: por nombre, dentro de su device.
  const send = (v: string) => (def.device ? { device: def.device, command: `{{ ${v} }}` } : { command: `b64:{{ ${v} }}` });
  return {
    id: configId,
    alias: `Aire acondicionado: ${def.name}`,
    description:
      'Creada por Consus Home. Manda el código infrarrojo del aire por Broadlink cada vez que cambian sus ayudantes (modo, temperatura, ventilador, oscilación). Para cambiar el aire usá esos ayudantes; para reconfigurarlo, borralo y crealo de nuevo desde la app.',
    mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: watched, to: null }],
    conditions: [],
    actions: [
      // Debounce: si se tocan varias cosas seguidas (p. ej. +1 +1 +1) se manda solo el último código.
      { delay: { milliseconds: 600 } },
      { variables: { code: CODE_TEMPLATE } },
      { condition: 'template', value_template: '{{ code | string | length > 0 }}' },
      {
        if: [
          {
            condition: 'template',
            value_template: "{{ codes.on is defined and trigger.entity_id == ac.mode and trigger.from_state is not none and trigger.from_state.state == 'off' and states(ac.mode) != 'off' }}",
          },
        ],
        then: [
          { action: 'remote.send_command', target: { entity_id: def.remote }, data: send('codes.on') },
          { delay: { milliseconds: 500 } },
        ],
      },
      { action: 'remote.send_command', target: { entity_id: def.remote }, data: send('code') },
    ],
    variables: { ac: def, codes },
  };
}

/** Crea los ayudantes y la automatización. Devuelve el entity_id del clima virtual. */
export async function createIrClimate(client: HaClient, name: string, icon: string | null, s: IrSetup): Promise<string> {
  const entities = activeLayer?.currentEntities() ?? {};
  const file = s.file;
  if (!file || !s.remote) throw new Error('Falta elegir el Broadlink y el modelo del aire.');
  const base = slugify(name) || 'aire';
  let slug = base;
  for (let i = 2; entities[`climate.${slug}`]; i++) slug = `${base}_${i}`;
  const configId = `${AUTOMATION_PREFIX}${slug}_${Date.now().toString(36)}`;
  const codes = trimCommands(file, s);

  const created: string[] = [];
  const helper = async (domain: 'input_select' | 'input_number', config: Record<string, unknown>) => {
    const id = await client.createHelper(domain, config);
    created.push(id);
    try {
      await client.updateEntity(id, { hidden_by: 'user' });
    } catch {
      /* ocultarlo es cosmético */
    }
    return id;
  };

  try {
    const swingModes = file.swingModes ?? [];
    const precision = file.precision ?? 1;
    const mode = await helper('input_select', { name: `${name} · modo`, icon: icon ?? 'mdi:air-conditioner', options: ['off', ...s.modes] });
    const temp = await helper('input_number', {
      name: `${name} · temperatura`,
      icon: 'mdi:thermometer',
      min: file.minTemperature,
      max: file.maxTemperature,
      step: precision,
      mode: 'slider',
      unit_of_measurement: '°C',
    });
    const fan = s.fans.length ? await helper('input_select', { name: `${name} · ventilador`, icon: 'mdi:fan', options: s.fans }) : null;
    const swing = s.swing === SWING_CONTROL && swingModes.length ? await helper('input_select', { name: `${name} · oscilación`, icon: 'mdi:arrow-oscillating', options: swingModes }) : null;

    // Valores iniciales razonables (antes de crear la automatización, así no se manda nada todavía).
    const t0 = Math.min(file.maxTemperature, Math.max(file.minTemperature, 24));
    await client.callService('input_number', 'set_value', { value: t0 }, { entity_id: temp });
    const autoFan = s.fans.find((f) => /^auto/i.test(f));
    if (fan && autoFan) await client.callService('input_select', 'select_option', { option: autoFan }, { entity_id: fan });

    const def: IrClimateDef = {
      v: 1,
      name,
      slug,
      remote: s.remote,
      mode,
      temp,
      fan,
      swing,
      sensor: s.sensor,
      humidity: s.humidity,
      manufacturer: file.manufacturer ?? s.source?.brand,
      models: s.source?.models ?? file.supportedModels,
      device_code: s.source?.code,
      device: s.learned?.device ?? null,
    };
    const autoId = await client.saveAutomation(buildAutomation(configId, def, codes));
    activeLayer?.register(configId, autoId, def);
    return `climate.${slug}`;
  } catch (e) {
    // Deshacer lo que se alcanzó a crear.
    const reg = activeLayer?.registryEntries() ?? [];
    for (const id of created) {
      const entry = reg.find((r) => r.entity_id === id);
      if (entry) await client.deleteEntity(entry).catch(() => undefined);
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Capa virtual: climate.* armado a partir de los ayudantes
// ---------------------------------------------------------------------------

const F_TARGET_TEMP = 1;
const F_FAN = 8;
const F_SWING = 32;
const F_OFF = 128;
const F_ON = 256;

const lastModeKey = (configId: string) => `consus-ha:ir-last:${configId}`;

class IrClimateLayer {
  private defs = new Map<string, { def: IrClimateDef; autoId: string }>(); // configId -> def
  private tried = new Set<string>();
  /** Automatizaciones ya vistas en el estado: recién ahí, si desaparecen, se borra el aire. */
  private seen = new Set<string>();
  private raw: HassEntities | null = null;
  private rawReg: Registries | null = null;
  private entityCbs = new Set<(e: HassEntities) => void>();
  private regCbs = new Set<(r: Registries) => void>();

  constructor(private inner: HaClient) {}

  register(configId: string, autoId: string, def: IrClimateDef) {
    this.defs.set(configId, { def, autoId });
    this.tried.add(configId);
    this.emit();
  }

  currentEntities() {
    return this.augmentEntities();
  }

  registryEntries() {
    return this.rawReg?.entities ?? [];
  }

  private byEntity(entityId: string) {
    if (domainOf(entityId) !== 'climate') return null;
    for (const [configId, d] of this.defs) if (`climate.${d.def.slug}` === entityId) return { configId, ...d };
    return null;
  }

  // ----- entidades -----
  onEntities = (raw: HassEntities) => {
    this.raw = raw;
    const present = new Set<string>();
    for (const e of Object.values(raw)) {
      const cid = e.attributes.id;
      if (domainOf(e.entity_id) !== 'automation' || typeof cid !== 'string' || !cid.startsWith(AUTOMATION_PREFIX)) continue;
      present.add(cid);
      this.seen.add(cid);
      if (this.tried.has(cid)) continue;
      this.tried.add(cid);
      this.inner
        .getAutomationConfig(e.entity_id)
        .then((cfg) => {
          const def = (cfg?.variables as any)?.ac as IrClimateDef | undefined;
          if (def?.v === 1 && def.mode && def.temp && def.remote) {
            this.defs.set(cid, { def, autoId: e.entity_id });
            this.emit();
          }
        })
        .catch(() => undefined);
    }
    for (const cid of [...this.defs.keys()]) if (this.seen.has(cid) && !present.has(cid)) this.defs.delete(cid);
    this.emitEntities();
  };

  private build(configId: string, autoId: string, def: IrClimateDef, ents: HassEntities): HassEntity | null {
    const mode = ents[def.mode];
    const temp = ents[def.temp];
    if (!mode || !temp) return null;
    const remote = ents[def.remote];
    const fan = def.fan ? ents[def.fan] : undefined;
    const swing = def.swing ? ents[def.swing] : undefined;
    const num = (e: HassEntity | undefined) => {
      const v = Number(e?.state);
      return e && e.state !== '' && Number.isFinite(v) ? v : undefined;
    };
    const unavailable = !remote || remote.state === 'unavailable';
    if (!unavailable && mode.state !== 'off') localStorage.setItem(lastModeKey(configId), mode.state);
    const stamps = [mode, temp, fan, swing].filter(Boolean).map((e) => e!.last_changed);
    const latest = stamps.sort().at(-1) ?? mode.last_changed;
    return {
      entity_id: `climate.${def.slug}`,
      state: unavailable ? 'unavailable' : mode.state,
      attributes: {
        friendly_name: def.name,
        icon: mode.attributes.icon ?? 'mdi:air-conditioner',
        hvac_modes: mode.attributes.options ?? ['off'],
        min_temp: temp.attributes.min,
        max_temp: temp.attributes.max,
        target_temp_step: temp.attributes.step,
        temperature: num(temp) ?? null,
        current_temperature: num(def.sensor ? ents[def.sensor] : undefined),
        current_humidity: num(def.humidity ? ents[def.humidity] : undefined),
        ...(fan ? { fan_mode: fan.state, fan_modes: fan.attributes.options } : {}),
        ...(swing ? { swing_mode: swing.state, swing_modes: swing.attributes.options } : {}),
        supported_features: F_TARGET_TEMP | F_OFF | F_ON | (fan ? F_FAN : 0) | (swing ? F_SWING : 0),
        temperature_unit: '°C',
        ir_remote: def.remote,
        ir_remote_off: remote?.state === 'off',
        ir_config_id: configId,
        ir_automation: autoId,
        ir_device: def.device ?? undefined,
        ir_manufacturer: def.manufacturer,
        ir_models: def.models,
      },
      last_changed: latest,
      last_updated: latest,
      context: mode.context,
    } as HassEntity;
  }

  private augmentEntities(): HassEntities {
    const raw = this.raw ?? {};
    if (!this.defs.size) return raw;
    const out: HassEntities = { ...raw };
    for (const [configId, { def, autoId }] of this.defs) {
      const e = this.build(configId, autoId, def, raw);
      if (e && !raw[e.entity_id]) out[e.entity_id] = e;
    }
    return out;
  }

  private emitEntities() {
    if (!this.raw) return;
    const snapshot = this.augmentEntities();
    this.entityCbs.forEach((cb) => cb(snapshot));
  }

  // ----- registro -----
  onRegistries = (r: Registries) => {
    this.rawReg = r;
    this.emitRegistries();
  };

  private augmentRegistries(): Registries {
    const r = this.rawReg!;
    if (!this.defs.size) return r;
    const byId = new Map(r.entities.map((e) => [e.entity_id, e]));
    const virtual: EntityRegistryEntry[] = [];
    for (const [configId, { def }] of this.defs) {
      const modeReg = byId.get(def.mode);
      virtual.push({
        entity_id: `climate.${def.slug}`,
        name: null,
        icon: modeReg?.icon ?? null,
        area_id: modeReg?.area_id ?? null,
        device_id: null,
        platform: IR_PLATFORM,
        unique_id: configId,
        config_entry_id: null,
        hidden_by: null,
        disabled_by: null,
        original_name: def.name,
      });
    }
    return { ...r, entities: [...r.entities, ...virtual] };
  }

  private emitRegistries() {
    if (!this.rawReg) return;
    const snapshot = this.augmentRegistries();
    this.regCbs.forEach((cb) => cb(snapshot));
  }

  private emit() {
    this.emitEntities();
    this.emitRegistries();
  }

  // ----- API envuelta -----
  subscribeEntities = (cb: (e: HassEntities) => void) => {
    this.entityCbs.add(cb);
    if (this.raw) cb(this.augmentEntities());
    const unsub = this.entityCbs.size === 1 ? this.inner.subscribeEntities(this.onEntities) : null;
    if (unsub) this.unsubs.push(unsub);
    return () => {
      this.entityCbs.delete(cb);
    };
  };

  subscribeRegistries = (cb: (r: Registries) => void) => {
    this.regCbs.add(cb);
    if (this.rawReg) cb(this.augmentRegistries());
    const unsub = this.regCbs.size === 1 ? this.inner.subscribeRegistries(this.onRegistries) : null;
    if (unsub) this.unsubs.push(unsub);
    return () => {
      this.regCbs.delete(cb);
    };
  };

  private unsubs: Array<() => void> = [];

  callService = async (domain: string, service: string, data: Record<string, unknown> = {}, target?: { entity_id: string | string[] }) => {
    const ids = target?.entity_id ? ([] as string[]).concat(target.entity_id) : [];
    const virtual = ids.map((id) => this.byEntity(id)).filter(Boolean) as Array<{ configId: string; def: IrClimateDef }>;
    if (!virtual.length) return this.inner.callService(domain, service, data, target);
    const rest = ids.filter((id) => !this.byEntity(id));
    await Promise.all([
      ...virtual.map((v) => this.virtualCall(v.configId, v.def, domain, service, data)),
      rest.length ? this.inner.callService(domain, service, data, { entity_id: rest }) : Promise.resolve(),
    ]);
  };

  private async virtualCall(configId: string, def: IrClimateDef, domain: string, service: string, data: Record<string, unknown>) {
    const ents = this.raw ?? {};
    const select = (entity: string | null, option: unknown) => {
      if (!entity || option == null) return Promise.resolve();
      const opts: string[] = ents[entity]?.attributes.options ?? [];
      if (opts.length && !opts.includes(String(option))) throw new Error(`"${String(option)}" no es una opción de ${def.name}.`);
      return this.inner.callService('input_select', 'select_option', { option: String(option) }, { entity_id: entity });
    };
    const lastMode = () => {
      const opts: string[] = (ents[def.mode]?.attributes.options ?? []).filter((o: string) => o !== 'off');
      const saved = localStorage.getItem(lastModeKey(configId));
      return saved && opts.includes(saved) ? saved : (opts.find((o) => o === 'cool') ?? opts[0]);
    };
    if (domain !== 'climate' && domain !== 'homeassistant') throw new Error(`El aire ${def.name} no entiende ${domain}.${service}.`);
    switch (service) {
      case 'set_hvac_mode':
        return select(def.mode, data.hvac_mode);
      case 'set_temperature': {
        if (data.temperature != null) {
          const t = ents[def.temp]?.attributes ?? {};
          const step = Number(t.step ?? 1);
          const v = Math.min(Number(t.max ?? 30), Math.max(Number(t.min ?? 16), Math.round(Number(data.temperature) / step) * step));
          await this.inner.callService('input_number', 'set_value', { value: v }, { entity_id: def.temp });
        }
        return select(def.mode, data.hvac_mode);
      }
      case 'set_fan_mode':
        return select(def.fan, data.fan_mode);
      case 'set_swing_mode':
        return select(def.swing, data.swing_mode);
      case 'turn_on':
        return select(def.mode, lastMode());
      case 'turn_off':
        return select(def.mode, 'off');
      case 'toggle':
        return select(def.mode, ents[def.mode]?.state === 'off' ? lastMode() : 'off');
      default:
        throw new Error(`El aire ${def.name} no entiende ${domain}.${service}.`);
    }
  }

  updateEntity = async (entityId: string, changes: EntityChanges) => {
    const v = this.byEntity(entityId);
    if (!v) return this.inner.updateEntity(entityId, changes);
    const helpers = [v.def.mode, v.def.temp, v.def.fan, v.def.swing].filter(Boolean) as string[];
    if ('area_id' in changes) for (const h of helpers) await this.inner.updateEntity(h, { area_id: changes.area_id });
    if ('icon' in changes) await this.inner.updateEntity(v.def.mode, { icon: changes.icon });
    if (changes.name && changes.name !== v.def.name) {
      const cfg = await this.inner.getAutomationConfig(v.autoId);
      if (!cfg) throw new Error('No se encontró la automatización del aire.');
      const def = { ...v.def, name: changes.name };
      await this.inner.saveAutomation({ ...cfg, alias: `Aire acondicionado: ${def.name}`, variables: { ...(cfg.variables as object), ac: def } });
      this.register(v.configId, v.autoId, def);
    }
    this.emit();
  };

  deleteEntity = async (entry: EntityRegistryEntry) => {
    if (entry.platform !== IR_PLATFORM || !entry.unique_id) return this.inner.deleteEntity(entry);
    const d = this.defs.get(entry.unique_id);
    if (d?.def.device) {
      // Borrar también los códigos aprendidos del Broadlink.
      const cfg = await this.inner.getAutomationConfig(d.autoId).catch(() => null);
      const names = [...new Set(allCodes((cfg?.variables as any)?.codes))];
      if (names.length) await this.inner.callService('remote', 'delete_command', { device: d.def.device, command: names }, { entity_id: d.def.remote }).catch(() => undefined);
    }
    await this.inner.deleteAutomation(entry.unique_id);
    if (d) {
      const helpers = [d.def.mode, d.def.temp, d.def.fan, d.def.swing].filter(Boolean) as string[];
      for (const h of helpers) {
        const reg = this.rawReg?.entities.find((r) => r.entity_id === h);
        if (reg) await this.inner.deleteEntity(reg).catch(() => undefined);
      }
    }
    this.defs.delete(entry.unique_id);
    this.emit();
  };

  getHistory = (entityId: string, hours: number) => {
    const v = this.byEntity(entityId);
    return this.inner.getHistory(v ? (v.def.sensor ?? v.def.temp) : entityId, hours);
  };

  close = () => {
    this.unsubs.forEach((u) => u());
    this.entityCbs.clear();
    this.regCbs.clear();
    if (activeLayer === this) activeLayer = null;
    this.inner.close();
  };
}

let activeLayer: IrClimateLayer | null = null;

/** Envuelve un cliente para que los aires por infrarrojo aparezcan como climate.* normales. */
export function withIrClimates(inner: HaClient): HaClient {
  const layer = new IrClimateLayer(inner);
  activeLayer = layer;
  const overrides: Partial<Record<keyof HaClient, unknown>> = {
    subscribeEntities: layer.subscribeEntities,
    subscribeRegistries: layer.subscribeRegistries,
    callService: layer.callService,
    updateEntity: layer.updateEntity,
    deleteEntity: layer.deleteEntity,
    getHistory: layer.getHistory,
    close: layer.close,
  };
  return new Proxy(inner, {
    get(target, prop, receiver) {
      if (prop in overrides) return overrides[prop as keyof HaClient];
      const v = Reflect.get(target, prop, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

export const isIrClimate = (e: HassEntity | undefined) => !!e?.attributes.ir_config_id;
