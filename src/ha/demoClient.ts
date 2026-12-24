import { hsToRgb, isRgb, rgbToHs } from '../lib/color';
import { slugify } from '../lib/format';
import { durationToSeconds, type AutomationConfig, type Raw } from './automation';
import { domainOf } from './domains';
import type { Dashboard, DashboardInput, LovelaceConfig } from './lovelace';
import type {
  Area,
  EntityChanges,
  EntityRegistryEntry,
  FlowHandler,
  HaClient,
  HassEntities,
  HassEntity,
  HelperDomain,
  HistoryPoint,
  Registries,
  SceneConfig,
  ScriptConfig,
  TemplateResult,
} from './types';

/**
 * Casa simulada en memoria: permite probar toda la UI (incluida la creación de entidades)
 * sin tener un Home Assistant a mano.
 */

type Attrs = Record<string, unknown>;
const iso = () => new Date().toISOString();

function mk(entity_id: string, state: string, attributes: Attrs = {}): HassEntity {
  const t = iso();
  return { entity_id, state, attributes, last_changed: t, last_updated: t, context: { id: '', parent_id: null, user_id: null } } as HassEntity;
}

const AREAS: Area[] = [
  { area_id: 'living', name: 'Living', icon: 'mdi:sofa' },
  { area_id: 'cocina', name: 'Cocina', icon: 'mdi:silverware-fork-knife' },
  { area_id: 'dormitorio', name: 'Dormitorio', icon: 'mdi:bed' },
  { area_id: 'oficina', name: 'Oficina', icon: 'mdi:desk' },
  { area_id: 'bano', name: 'Baño', icon: 'mdi:shower' },
  { area_id: 'exterior', name: 'Exterior', icon: 'mdi:tree' },
];

const ct = { supported_color_modes: ['color_temp'], color_mode: 'color_temp', min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 };

const SEED: Array<[string, string, Attrs, string | null]> = [
  ['light.living_techo', 'on', { friendly_name: 'Luz de techo', brightness: 190, color_temp_kelvin: 3000, ...ct }, 'living'],
  ['light.living_tira_led', 'on', { friendly_name: 'Tira LED', brightness: 120, supported_color_modes: ['hs', 'color_temp'], color_mode: 'hs', hs_color: [265, 70], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }, 'living'],
  ['light.cocina', 'off', { friendly_name: 'Luz cocina', supported_color_modes: ['brightness'] }, 'cocina'],
  ['light.cocina_bajo_alacena', 'off', { friendly_name: 'Bajo alacena', supported_color_modes: ['onoff'] }, 'cocina'],
  ['light.dormitorio_velador', 'off', { friendly_name: 'Velador', ...ct }, 'dormitorio'],
  ['light.oficina_escritorio', 'on', { friendly_name: 'Lámpara escritorio', brightness: 255, color_temp_kelvin: 5200, ...ct }, 'oficina'],
  ['light.bano', 'off', { friendly_name: 'Luz baño', supported_color_modes: ['brightness'] }, 'bano'],
  ['light.jardin', 'off', { friendly_name: 'Luces jardín', supported_color_modes: ['onoff'] }, 'exterior'],
  ['switch.cafetera', 'off', { friendly_name: 'Cafetera', device_class: 'outlet' }, 'cocina'],
  ['switch.oficina_monitor', 'on', { friendly_name: 'Monitor', device_class: 'outlet' }, 'oficina'],
  ['switch.riego', 'off', { friendly_name: 'Riego', icon: 'mdi:sprinkler-variant', device_class: 'switch' }, 'exterior'],
  ['climate.living', 'heat', { friendly_name: 'Calefacción', current_temperature: 20.5, temperature: 22, hvac_modes: ['off', 'heat', 'cool', 'auto'], hvac_action: 'heating', min_temp: 7, max_temp: 30, target_temp_step: 0.5 }, 'living'],
  ['climate.dormitorio', 'off', { friendly_name: 'Aire acondicionado', current_temperature: 19.8, temperature: 24, hvac_modes: ['off', 'cool', 'heat', 'dry', 'fan_only'], hvac_action: 'off', min_temp: 16, max_temp: 30, target_temp_step: 1 }, 'dormitorio'],
  ['remote.broadlink_living', 'on', { friendly_name: 'Broadlink living', icon: 'mdi:remote' }, 'living'],
  ['remote.broadlink_dormitorio', 'on', { friendly_name: 'Broadlink dormitorio', icon: 'mdi:remote' }, 'dormitorio'],
  ['cover.living_persiana', 'open', { friendly_name: 'Persiana', current_position: 70, supported_features: 15 }, 'living'],
  ['cover.dormitorio_cortina', 'closed', { friendly_name: 'Cortina', current_position: 0, device_class: 'curtain', supported_features: 15 }, 'dormitorio'],
  ['cover.garage', 'closed', { friendly_name: 'Portón garage', device_class: 'garage', supported_features: 3 }, 'exterior'],
  ['fan.oficina', 'on', { friendly_name: 'Ventilador', percentage: 50, percentage_step: 25 }, 'oficina'],
  ['media_player.living_tv', 'playing', { friendly_name: 'Televisor', media_title: 'Interstellar', media_artist: 'Netflix', volume_level: 0.35, is_volume_muted: false, source: 'Netflix' }, 'living'],
  ['media_player.cocina_parlante', 'idle', { friendly_name: 'Parlante', device_class: 'speaker', volume_level: 0.5 }, 'cocina'],
  ['lock.puerta_principal', 'locked', { friendly_name: 'Puerta principal' }, 'exterior'],
  ['vacuum.robot', 'docked', { friendly_name: 'Aspiradora', battery_level: 92 }, 'living'],
  ['sensor.living_temperatura', '21.3', { friendly_name: 'Temperatura living', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'living'],
  ['sensor.living_humedad', '48', { friendly_name: 'Humedad living', device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' }, 'living'],
  ['sensor.cocina_temperatura', '23.1', { friendly_name: 'Temperatura cocina', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'cocina'],
  ['sensor.dormitorio_temperatura', '19.8', { friendly_name: 'Temperatura dormitorio', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'dormitorio'],
  ['sensor.dormitorio_humedad', '52', { friendly_name: 'Humedad dormitorio', device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' }, 'dormitorio'],
  ['sensor.oficina_temperatura', '22.4', { friendly_name: 'Temperatura oficina', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'oficina'],
  ['sensor.oficina_co2', '640', { friendly_name: 'CO₂ oficina', device_class: 'carbon_dioxide', unit_of_measurement: 'ppm', state_class: 'measurement' }, 'oficina'],
  ['sensor.exterior_temperatura', '14.2', { friendly_name: 'Temperatura exterior', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'exterior'],
  ['sensor.consumo_casa', '842', { friendly_name: 'Consumo de la casa', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }, null],
  ['sensor.energia_hoy', '7.6', { friendly_name: 'Energía hoy', device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' }, null],
  ['binary_sensor.puerta_entrada', 'off', { friendly_name: 'Puerta de entrada', device_class: 'door' }, 'exterior'],
  ['binary_sensor.ventana_cocina', 'on', { friendly_name: 'Ventana cocina', device_class: 'window' }, 'cocina'],
  ['binary_sensor.movimiento_living', 'off', { friendly_name: 'Movimiento living', device_class: 'motion' }, 'living'],
  ['binary_sensor.bano_movimiento', 'on', { friendly_name: 'Movimiento baño', device_class: 'motion' }, 'bano'],
  ['binary_sensor.bano_fuga', 'off', { friendly_name: 'Fuga de agua', device_class: 'moisture' }, 'bano'],
  ['scene.cine', '2026-12-18T21:10:00+00:00', { friendly_name: 'Modo cine', icon: 'mdi:movie-open' }, null],
  ['scene.buenas_noches', '2026-12-18T23:40:00+00:00', { friendly_name: 'Buenas noches', icon: 'mdi:weather-night' }, null],
  ['scene.despertar', '2026-12-19T07:00:00+00:00', { friendly_name: 'Despertar', icon: 'mdi:weather-sunset-up' }, null],
  ['script.salir_de_casa', 'off', { friendly_name: 'Salir de casa', icon: 'mdi:exit-run' }, null],
  ['input_boolean.modo_vacaciones', 'off', { friendly_name: 'Modo vacaciones', icon: 'mdi:palm-tree' }, null],
  ['automation.luces_atardecer', 'on', { friendly_name: 'Luces al atardecer' }, null],
  ['automation.apagar_todo_al_salir', 'on', { friendly_name: 'Apagar todo al salir' }, null],
  ['sun.sun', 'below_horizon', { friendly_name: 'Sol' }, null],
];

const ALL_LIGHTS = SEED.map(([id]) => id).filter((id) => id.startsWith('light.'));

const SEED_AUTOMATIONS: Record<string, AutomationConfig> = {
  'automation.luces_atardecer': {
    id: '1001',
    alias: 'Luces al atardecer',
    description: '',
    mode: 'single',
    triggers: [{ trigger: 'sun', event: 'sunset', offset: '-00:15:00' }],
    conditions: [],
    actions: [{ action: 'light.turn_on', target: { entity_id: ['light.jardin', 'light.living_techo'] }, data: { brightness_pct: 70 } }],
  },
  'automation.apagar_todo_al_salir': {
    id: '1002',
    alias: 'Apagar todo al salir',
    description: '',
    mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'lock.puerta_principal', to: 'locked' }],
    conditions: [{ condition: 'state', entity_id: 'binary_sensor.movimiento_living', state: 'off' }],
    actions: [
      { action: 'light.turn_off', target: { entity_id: ALL_LIGHTS } },
      { action: 'media_player.turn_off', target: { entity_id: 'media_player.living_tv' } },
      { action: 'persistent_notification.create', data: { message: 'Apagué todo. ¡Buen día!' } },
    ],
  },
};

const DEMO_DASHBOARDS: Dashboard[] = [
  { id: 'panel_seguridad', url_path: 'panel-seguridad', title: 'Seguridad', icon: 'mdi:shield-home', show_in_sidebar: true, require_admin: false, mode: 'storage' },
  { id: 'energia', url_path: 'energia', title: 'Energía', icon: 'mdi:lightning-bolt', show_in_sidebar: true, require_admin: true, mode: 'yaml' },
];

const DEMO_CONFIGS: Record<string, LovelaceConfig> = {
  __default: {
    title: 'Casa',
    views: [
      {
        title: 'Casa',
        path: 'casa',
        icon: 'mdi:home',
        type: 'sections',
        max_columns: 3,
        sections: [
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Living', icon: 'mdi:sofa' },
              { type: 'tile', entity: 'light.living_techo' },
              { type: 'tile', entity: 'light.living_tira_led' },
              { type: 'tile', entity: 'climate.living', name: 'Calefacción' },
              { type: 'tile', entity: 'cover.living_persiana' },
              { type: 'media-control', entity: 'media_player.living_tv' },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Cocina y oficina', icon: 'mdi:silverware-fork-knife' },
              { type: 'tile', entity: 'light.cocina' },
              { type: 'tile', entity: 'switch.cafetera' },
              { type: 'tile', entity: 'light.oficina_escritorio' },
              { type: 'tile', entity: 'fan.oficina' },
              { type: 'gauge', entity: 'sensor.oficina_co2', name: 'CO₂ oficina', min: 400, max: 1500 },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Clima', icon: 'mdi:thermometer' },
              { type: 'glance', entities: ['sensor.living_temperatura', 'sensor.dormitorio_temperatura', 'sensor.oficina_temperatura', 'sensor.exterior_temperatura'] },
              { type: 'history-graph', title: 'Temperatura living', entities: ['sensor.living_temperatura'], hours_to_show: 24 },
            ],
          },
        ],
      },
      {
        // Vista con el formato que arma el editor de Home Assistant (features, grid_options, column_span).
        title: 'Living Room',
        path: 'living-room',
        icon: 'mdi:sofa',
        type: 'sections',
        max_columns: 4,
        sections: [
          { type: 'grid', column_span: 4, cards: [{ type: 'heading', heading: 'Living Room', icon: 'mdi:sofa' }] },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Luces', heading_style: 'subtitle' },
              { type: 'tile', entity: 'light.living_techo', features: [{ type: 'light-brightness' }, { type: 'light-color-temp' }, { type: 'light-color-favorites' }] },
              { type: 'tile', entity: 'light.living_tira_led', features: [{ type: 'light-brightness' }, { type: 'light-color-temp' }, { type: 'light-color-favorites' }] },
              { type: 'tile', entity: 'scene.cine' },
              { type: 'tile', entity: 'scene.buenas_noches' },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Cortinas', heading_style: 'subtitle' },
              { type: 'tile', entity: 'cover.living_persiana', features: [{ type: 'cover-open-close' }] },
              { type: 'tile', entity: 'scene.despertar', features: [{ type: 'button' }] },
              { type: 'tile', entity: 'script.salir_de_casa', features: [{ type: 'button' }] },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Clima', heading_style: 'subtitle' },
              { type: 'tile', entity: 'climate.living', grid_options: { columns: 3, rows: 1 } },
              { type: 'tile', entity: 'climate.dormitorio', grid_options: { columns: 3, rows: 1 } },
              { type: 'tile', entity: 'fan.oficina', grid_options: { columns: 3, rows: 1 } },
              { type: 'tile', entity: 'switch.riego', grid_options: { columns: 3, rows: 1 } },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Aspiradora', heading_style: 'subtitle' },
              { type: 'tile', entity: 'vacuum.robot', features: [{ type: 'vacuum-commands', commands: ['start_pause', 'stop', 'return_home'] }] },
              { type: 'tile', entity: 'sensor.living_humedad' },
              { type: 'tile', entity: 'binary_sensor.movimiento_living' },
            ],
          },
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Cocina', icon: 'mdi:fridge' },
              { type: 'heading', heading: 'Luces', heading_style: 'subtitle', grid_options: { columns: 6 } },
              { type: 'heading', heading: 'Enchufes', heading_style: 'subtitle', grid_options: { columns: 6 } },
              { type: 'tile', entity: 'light.cocina', features: [{ type: 'toggle' }, { type: 'light-brightness' }] },
              { type: 'tile', entity: 'switch.cafetera', features: [{ type: 'toggle' }] },
              { type: 'tile', entity: 'switch.oficina_monitor', features: [{ type: 'toggle' }] },
            ],
          },
        ],
      },
      {
        title: 'Escenas',
        path: 'escenas',
        icon: 'mdi:palette',
        cards: [
          { type: 'entities', title: 'Escenas y scripts', entities: ['scene.cine', 'scene.buenas_noches', 'scene.despertar', 'script.salir_de_casa'] },
          { type: 'entities', title: 'Modos', entities: ['input_boolean.modo_vacaciones', { type: 'divider' }, 'automation.luces_atardecer', 'automation.apagar_todo_al_salir'] },
        ],
      },
    ],
  },
  'panel-seguridad': {
    title: 'Seguridad',
    views: [
      {
        title: 'Seguridad',
        path: 'seguridad',
        cards: [
          {
            type: 'markdown',
            content: "## Estado de la casa\nLa puerta principal está **{{ 'cerrada' if is_state('lock.puerta_principal', 'locked') else 'abierta' }}** y afuera hace **{{ states('sensor.exterior_temperatura') }} °C**.",
          },
          { type: 'entities', title: 'Accesos', entities: ['lock.puerta_principal', 'binary_sensor.puerta_entrada', 'cover.garage', { type: 'section', label: 'Ventanas' }, 'binary_sensor.ventana_cocina'] },
          { type: 'glance', title: 'Sensores', entities: ['binary_sensor.movimiento_living', 'binary_sensor.bano_movimiento', 'binary_sensor.bano_fuga'] },
          {
            type: 'conditional',
            conditions: [{ condition: 'state', entity: 'binary_sensor.ventana_cocina', state: 'on' }],
            card: { type: 'markdown', content: '⚠️ **La ventana de la cocina está abierta.**' },
          },
          { type: 'picture-glance', title: 'Cámara entrada', camera_image: 'camera.entrada', entities: [] },
        ],
      },
    ],
  },
  energia: {
    title: 'Energía',
    views: [
      {
        title: 'Consumo',
        path: 'consumo',
        cards: [
          { type: 'gauge', entity: 'sensor.consumo_casa', name: 'Consumo actual', min: 0, max: 3000 },
          { type: 'sensor', entity: 'sensor.energia_hoy', name: 'Energía hoy' },
          { type: 'history-graph', title: 'Potencia', entities: ['sensor.consumo_casa'], hours_to_show: 24 },
          { type: 'custom:apexcharts-card', header: { title: 'Tarjeta personalizada' } },
        ],
      },
    ],
  },
};

const list = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const targetIds = (a: Raw): string[] => [...list(a.target?.entity_id), ...list(a.entity_id), ...list(a.data?.entity_id)].map(String);
const hm = (d = new Date()) => d.toTimeString().slice(0, 5);

const TOGGLE_DOMAINS =new Set(['light', 'switch', 'fan', 'input_boolean', 'automation', 'media_player']);

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

function regEntry(entity_id: string, area_id: string | null, extra: Partial<EntityRegistryEntry> = {}): EntityRegistryEntry {
  return {
    entity_id,
    name: null,
    icon: null,
    area_id,
    device_id: null,
    platform: 'demo',
    unique_id: entity_id,
    config_entry_id: null,
    hidden_by: null,
    disabled_by: null,
    entity_category: null,
    ...extra,
  };
}

export function createDemoClient(): HaClient {
  return new DemoClient();
}

class DemoClient implements HaClient {
  readonly mode = 'demo' as const;
  readonly url = 'demo';
  private entities: HassEntities = {};
  private areas: Area[] = AREAS.map((a) => ({ ...a }));
  private reg: EntityRegistryEntry[] = [];
  private templates = new Map<string, string>(); // entity_id -> template (template sensors)
  private groups = new Map<string, string[]>(); // entity_id -> members
  private scenes = new Map<string, SceneConfig['entities']>(); // entity_id -> estados
  private entityListeners = new Set<(e: HassEntities) => void>();
  private regListeners = new Set<(r: Registries) => void>();
  private templateListeners = new Set<() => void>();
  private notifyListeners = new Set<(n: { title?: string; message: string }) => void>();
  private automations = new Map<string, AutomationConfig>(); // entity_id -> config
  private scripts = new Map<string, ScriptConfig>(); // entity_id -> config (solo los creados desde la app)
  private runs = new Map<string, number>(); // entity_id -> ejecución vigente
  private changes: Array<{ id: string; from: string; to: string }> = [];
  private lastMinute = '';
  private tick: ReturnType<typeof setInterval>;

  constructor() {
    for (const [id, state, attrs, area] of SEED) {
      const auto = SEED_AUTOMATIONS[id];
      this.entities[id] = mk(id, state, auto ? { ...attrs, id: auto.id, mode: auto.mode, last_triggered: null, current: 0 } : attrs);
      const extra: Partial<EntityRegistryEntry> =
        domainOf(id) === 'input_boolean' ? { platform: 'input_boolean', unique_id: id.split('.')[1] } : auto ? { platform: 'automation', unique_id: auto.id } : {};
      this.reg.push(regEntry(id, area, extra));
      if (auto) this.automations.set(id, structuredClone(auto));
    }
    this.tick = setInterval(() => this.simulate(), 4000);
  }

  // ---------- internos ----------
  private emitEntities() {
    for (const [id, tpl] of this.templates) {
      const r = this.evaluate(tpl);
      this.patch(id, r.error ? 'unavailable' : (r.result ?? ''), {});
    }
    for (const [id, members] of this.groups) {
      const on = members.some((m) => ['on', 'open', 'unlocked'].includes(this.entities[m]?.state));
      const d = domainOf(id);
      this.patch(id, d === 'cover' ? (on ? 'open' : 'closed') : on ? 'on' : 'off', {});
    }
    const snapshot = { ...this.entities };
    this.entityListeners.forEach((l) => l(snapshot));
    this.templateListeners.forEach((l) => l());
    const changes = this.changes.splice(0);
    if (changes.length) this.onChanges(changes);
  }

  // ---------- motor de automatizaciones (simplificado) ----------
  private onChanges(changes: Array<{ id: string; from: string; to: string }>) {
    for (const [autoId, cfg] of this.automations) {
      if (this.entities[autoId]?.state !== 'on') continue;
      for (const t of list(cfg.triggers as Raw[])) {
        const kind = t.trigger ?? t.platform;
        for (const c of changes) {
          if (!list(t.entity_id).includes(c.id)) continue;
          let holds: () => boolean;
          if (kind === 'state') {
            if (!((t.to == null || String(t.to) === c.to) && (t.from == null || String(t.from) === c.from))) continue;
            holds = () => this.entities[c.id]?.state === c.to;
          } else if (kind === 'numeric_state') {
            const inRange = (v: number) => Number.isFinite(v) && (t.above == null || v > t.above) && (t.below == null || v < t.below);
            if (inRange(Number(c.from)) || !inRange(Number(c.to))) continue;
            holds = () => inRange(Number(this.entities[c.id]?.state));
          } else continue;
          const wait = durationToSeconds(t.for);
          if (wait) setTimeout(() => holds() && void this.fire(autoId), wait * 1000);
          else void this.fire(autoId);
        }
      }
    }
  }

  private checkCondition(c: Raw): boolean {
    switch (c.condition) {
      case 'state':
        return list(c.entity_id).every((id) => list(c.state).map(String).includes(this.entities[id]?.state));
      case 'numeric_state':
        return list(c.entity_id).every((id) => {
          const v = Number(this.entities[id]?.state);
          return Number.isFinite(v) && (c.above == null || v > c.above) && (c.below == null || v < c.below);
        });
      case 'sun': {
        const night = this.entities['sun.sun']?.state === 'below_horizon';
        return c.after === 'sunset' || c.before === 'sunrise' ? night : !night;
      }
      case 'time': {
        const now = hm();
        const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
        if (c.weekday && !list(c.weekday).includes(days[new Date().getDay()])) return false;
        const after = c.after?.slice(0, 5);
        const before = c.before?.slice(0, 5);
        if (after && before) return after <= before ? now >= after && now < before : now >= after || now < before;
        return (!after || now >= after) && (!before || now < before);
      }
      case 'and':
        return list(c.conditions as Raw[]).every((x) => this.checkCondition(x));
      case 'or':
        return list(c.conditions as Raw[]).some((x) => this.checkCondition(x));
      case 'not':
        return !list(c.conditions as Raw[]).some((x) => this.checkCondition(x));
      default:
        return true;
    }
  }

  private async fire(autoId: string, skipConditions = false) {
    const cfg = this.automations.get(autoId);
    if (!cfg || !this.entities[autoId]) return;
    if (!skipConditions && !list(cfg.conditions as Raw[]).every((c) => this.checkCondition(c))) return;
    const running = (this.entities[autoId].attributes.current ?? 0) > 0;
    if (running && (cfg.mode ?? 'single') === 'single') return;
    const run = (this.runs.get(autoId) ?? 0) + 1;
    this.runs.set(autoId, run); // con mode: restart, la ejecución anterior se corta sola
    this.patch(autoId, this.entities[autoId].state, { last_triggered: iso(), current: 1 });
    this.emitEntities();
    try {
      for (const a of list(cfg.actions as Raw[])) {
        if (this.runs.get(autoId) !== run && cfg.mode === 'restart') return;
        const service: string | undefined = a.action ?? a.service;
        if (service?.includes('.')) {
          const [domain, name] = service.split('.');
          const ids = targetIds(a);
          const data = { ...(a.data ?? {}) };
          delete data.entity_id;
          await this.callService(domain, name, data, ids.length ? { entity_id: ids } : undefined);
        } else if ('delay' in a) {
          await delay((durationToSeconds(a.delay) ?? 0) * 1000);
        }
      }
    } catch (e) {
      console.warn('[demo] la automatización falló', e);
    } finally {
      if (this.runs.get(autoId) === run && this.entities[autoId]) {
        this.patch(autoId, this.entities[autoId].state, { current: 0 });
        this.emitEntities();
      }
    }
  }

  /** Ejecuta la secuencia de un script creado desde la app (mientras corre queda "on"). */
  private async runScript(id: string) {
    const cfg = this.scripts.get(id);
    if (!cfg) return;
    try {
      for (const a of cfg.sequence as Raw[]) {
        const service: string | undefined = a.action ?? a.service;
        if (service?.includes('.')) {
          const [domain, name] = service.split('.');
          const ids = targetIds(a);
          const data = { ...(a.data ?? {}) };
          delete data.entity_id;
          await this.callService(domain, name, data, ids.length ? { entity_id: ids } : undefined);
        } else if ('delay' in a) {
          await delay((durationToSeconds(a.delay) ?? 0) * 1000);
        }
      }
    } catch (e) {
      console.warn('[demo] el script falló', e);
    } finally {
      if (this.entities[id]) {
        this.patch(id, 'off', { last_triggered: iso() });
        this.emitEntities();
      }
    }
  }

  async saveScript(config: ScriptConfig, id?: string) {
    await delay(350);
    const attrs: Attrs = { friendly_name: config.alias, mode: config.mode ?? 'single', icon: config.icon || undefined };
    let entityId: string;
    if (id) {
      entityId = `script.${id}`;
      if (!this.entities[entityId]) throw new Error('El script no existe');
      this.patch(entityId, this.entities[entityId].state, attrs);
    } else {
      entityId = `script.${this.uniqueId('script', config.alias)}`;
      this.entities[entityId] = mk(entityId, 'off', { ...attrs, last_triggered: null });
      this.reg.push(regEntry(entityId, null, { platform: 'script', unique_id: entityId.slice('script.'.length) }));
      this.emitRegistries();
    }
    this.scripts.set(entityId, structuredClone(config));
    this.emitEntities();
    return entityId;
  }

  async getScriptConfig(entry: EntityRegistryEntry) {
    await delay(150);
    const cfg = this.scripts.get(entry.entity_id);
    return cfg ? structuredClone(cfg) : null;
  }

  async getSceneConfig(entry: EntityRegistryEntry) {
    await delay(150);
    const entities = this.scenes.get(entry.entity_id);
    const e = this.entities[entry.entity_id];
    if (!entities || !e) return null;
    return { id: entry.unique_id!, name: String(e.attributes.friendly_name ?? ''), ...(e.attributes.icon ? { icon: String(e.attributes.icon) } : {}), entities: structuredClone(entities) };
  }

  private emitRegistries() {
    const r: Registries = { areas: [...this.areas], entities: [...this.reg], devices: [] };
    this.regListeners.forEach((l) => l(r));
  }

  private patch(id: string, state: string, attrs: Attrs) {
    const old = this.entities[id];
    if (!old) return;
    const t = iso();
    const changed = old.state !== state;
    if (changed) this.changes.push({ id, from: old.state, to: state });
    this.entities[id] = {
      ...old,
      state,
      attributes: { ...old.attributes, ...attrs },
      last_updated: t,
      last_changed: changed ? t : old.last_changed,
    };
  }

  private simulate() {
    const drift = (id: string, amount: number, digits = 1) => {
      const e = this.entities[id];
      if (!e) return;
      const v = Number(e.state) + (Math.random() - 0.5) * amount;
      this.patch(id, v.toFixed(digits), {});
    };
    drift('sensor.living_temperatura', 0.2);
    drift('sensor.oficina_temperatura', 0.2);
    drift('sensor.oficina_co2', 30, 0);
    const lightsOn = Object.values(this.entities).filter((e) => domainOf(e.entity_id) === 'light' && e.state === 'on').length;
    this.patch('sensor.consumo_casa', String(Math.round(420 + lightsOn * 45 + Math.random() * 120)), {});
    for (const e of Object.values(this.entities)) {
      if (domainOf(e.entity_id) === 'timer' && e.state === 'active' && new Date(e.attributes.finishes_at).getTime() <= Date.now()) {
        this.patch(e.entity_id, 'idle', { finishes_at: undefined, remaining: e.attributes.duration });
      }
    }
    const now = hm();
    if (now !== this.lastMinute) {
      this.lastMinute = now;
      for (const [autoId, cfg] of this.automations) {
        if (this.entities[autoId]?.state !== 'on') continue;
        if (list(cfg.triggers as Raw[]).some((t) => (t.trigger ?? t.platform) === 'time' && String(t.at).slice(0, 5) === now)) void this.fire(autoId);
      }
    }
    this.emitEntities();
  }

  /** Evaluador mínimo de plantillas para el modo demo (states(), state_attr(), aritmética simple). */
  private evaluate(template: string): TemplateResult {
    try {
      const out = template.replace(/\{\{([\s\S]*?)\}\}/g, (_, raw: string) => {
        let expr = raw.trim();
        let round: number | null = null;
        expr = expr.replace(/\|\s*round\((\d+)\)/g, (_m, n) => ((round = Number(n)), ''));
        expr = expr.replace(/\|\s*(float|int)(\(\d*\))?/g, '');
        expr = expr.replace(/states\(\s*['"]([\w.]+)['"]\s*\)/g, (_m, id: string) => {
          const s = this.entities[id];
          if (!s) throw new Error(`La entidad ${id} no existe`);
          return Number.isFinite(Number(s.state)) ? s.state : JSON.stringify(s.state);
        });
        expr = expr.replace(/is_state\(\s*['"]([\w.]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/g, (_m, id: string, st: string) =>
          String(this.entities[id]?.state === st),
        );
        expr = expr.replace(/state_attr\(\s*['"]([\w.]+)['"]\s*,\s*['"](\w+)['"]\s*\)/g, (_m, id: string, attr: string) =>
          JSON.stringify(this.entities[id]?.attributes[attr] ?? null),
        );
        expr = expr.replace(/'([^']*)'/g, (_m, str: string) => JSON.stringify(str));
        const ternary = /^(.+?)\s+if\s+(.+?)\s+else\s+(.+)$/.exec(expr);
        if (ternary) expr = `(${ternary[2]}) ? (${ternary[1]}) : (${ternary[3]})`;
        expr = expr.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\b/g, '!').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false');
        if (!/^[\d\s.+\-*/()%<>=!&|?:"a-zA-Z_À-ÿ]*$/.test(expr) || /[a-zA-Z_]/.test(expr.replace(/"[^"]*"|true|false|null/g, ''))) {
          throw new Error('El modo demo solo entiende states(), is_state(), state_attr() y operaciones simples');
        }
        let value = Function(`"use strict"; return (${expr || '""'});`)() as unknown;
        if (round != null && typeof value === 'number') value = Number(value.toFixed(round));
        if (typeof value === 'number' && round == null) value = Math.round(value * 100) / 100;
        return typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value);
      });
      return { result: out.trim() };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }

  // ---------- API ----------
  subscribeEntities(cb: (e: HassEntities) => void) {
    this.entityListeners.add(cb);
    setTimeout(() => cb({ ...this.entities }), 250);
    return () => {
      this.entityListeners.delete(cb);
    };
  }

  subscribeRegistries(cb: (r: Registries) => void) {
    this.regListeners.add(cb);
    setTimeout(() => cb({ areas: [...this.areas], entities: [...this.reg], devices: [] }), 200);
    return () => {
      this.regListeners.delete(cb);
    };
  }

  async callService(domain: string, service: string, data: Attrs = {}, target?: { entity_id: string | string[] }) {
    await delay();
    const ids = target?.entity_id ? ([] as string[]).concat(target.entity_id) : [];
    if (domain === 'notify' || domain === 'persistent_notification') {
      const n = { title: data.title ? String(data.title) : undefined, message: String(data.message ?? '') };
      this.notifyListeners.forEach((l) => l(n));
      return;
    }
    if (domain === 'automation' && service === 'trigger') {
      ids.forEach((id) => void this.fire(id, true));
      return;
    }
    if (domain === 'remote' && service === 'learn_command') {
      await delay(1800); // como si alguien apretara el control enseguida
      return;
    }
    if (domain === 'remote' && service === 'delete_command') return;
    if (domain === 'remote' && (service === 'turn_on' || service === 'turn_off')) {
      ids.forEach((id) => this.patch(id, service === 'turn_on' ? 'on' : 'off', {}));
      this.emitEntities();
      return;
    }
    if (domain === 'remote' && service === 'send_command') {
      const name = ids.map((id) => this.entities[id]?.attributes.friendly_name ?? id).join(', ');
      const n = { title: name, message: '📡 Se mandó el código infrarrojo' };
      this.notifyListeners.forEach((l) => l(n));
      return;
    }
    if (domain === 'scene' && service === 'apply') {
      this.applyScene((data.entities ?? {}) as SceneConfig['entities']);
      this.emitEntities();
      return;
    }
    for (const id of ids) {
      const e = this.entities[id];
      if (!e) throw new Error(`La entidad ${id} no existe`);
      // Grupos: el servicio se aplica a los miembros (el estado del grupo se recalcula a partir de ellos).
      const members = this.groups.get(id);
      if (members) {
        for (const m of members) if (this.entities[m]) this.applyService(this.entities[m], domain, service, data);
        continue;
      }
      this.applyService(e, domain, service, data);
      if (domain === 'scene' && service === 'turn_on') this.applyScene(this.scenes.get(id) ?? {});
      if (domain === 'script' && service === 'turn_on' && this.scripts.has(id)) void this.runScript(id);
    }
    this.emitEntities();
  }

  /** Lleva cada entidad al estado guardado en la escena. */
  private applyScene(states: SceneConfig['entities']) {
    for (const [id, st] of Object.entries(states)) {
      const e = this.entities[id];
      if (!e) continue;
      const d = domainOf(id);
      const { state, ...attrs } = st as Attrs;
      try {
        if (d === 'cover') {
          if (attrs.current_position != null) this.applyService(e, d, 'set_cover_position', { position: attrs.current_position });
          else this.applyService(e, d, state === 'closed' ? 'close_cover' : 'open_cover', {});
        } else if (d === 'fan' && state === 'on' && attrs.percentage != null) {
          this.applyService(e, d, 'set_percentage', { percentage: attrs.percentage });
        } else if (d === 'light' && state === 'on') {
          const data: Attrs = {};
          if (attrs.brightness != null) data.brightness_pct = Math.round(Number(attrs.brightness) / 2.55);
          if (attrs.color_temp_kelvin != null) data.color_temp_kelvin = attrs.color_temp_kelvin;
          if (isRgb(attrs.rgb_color)) data.rgb_color = attrs.rgb_color;
          this.applyService(e, d, 'turn_on', data);
        } else if (state === 'on' || state === 'off') {
          this.applyService(e, d, state === 'on' ? 'turn_on' : 'turn_off', {});
        }
      } catch {
        // El modo demo no simula todo: se ignora lo que no sabe aplicar.
      }
    }
  }

  private applyService(e: HassEntity, domain: string, service: string, data: Attrs) {
    const id = e.entity_id;
    const d = domainOf(id);
    const a = e.attributes;
    if (domain === 'homeassistant') domain = d;

    if (d === 'light' && service !== 'turn_off' && (service === 'turn_on' || e.state === 'off')) {
      const attrs: Attrs = {};
      if (data.brightness_pct != null) attrs.brightness = Math.round(Number(data.brightness_pct) * 2.55);
      else if (a.brightness == null && a.supported_color_modes?.[0] !== 'onoff') attrs.brightness = 255;
      if (data.color_temp_kelvin != null) Object.assign(attrs, { color_temp_kelvin: data.color_temp_kelvin, color_mode: 'color_temp', hs_color: undefined });
      if (data.hs_color != null) Object.assign(attrs, { hs_color: data.hs_color, color_mode: 'hs' });
      if (isRgb(data.rgb_color)) Object.assign(attrs, { hs_color: rgbToHs(data.rgb_color), rgb_color: data.rgb_color, color_mode: 'hs' });
      else if (Array.isArray(attrs.hs_color)) attrs.rgb_color = hsToRgb(attrs.hs_color[0], attrs.hs_color[1]);
      if (data.brightness != null) attrs.brightness = Number(data.brightness);
      this.patch(id, 'on', attrs);
      return;
    }
    if (TOGGLE_DOMAINS.has(d) && ['turn_on', 'turn_off', 'toggle'].includes(service)) {
      const next = service === 'toggle' ? (e.state === 'off' ? 'on' : 'off') : service === 'turn_on' ? 'on' : 'off';
      this.patch(id, d === 'media_player' && next === 'on' ? 'idle' : next, d === 'light' && next === 'off' ? { brightness: undefined } : {});
      return;
    }
    const key = `${d}.${service}`;
    switch (key) {
      case 'fan.set_percentage':
        this.patch(id, Number(data.percentage) > 0 ? 'on' : 'off', { percentage: data.percentage });
        return;
      case 'climate.set_temperature':
        this.patch(id, e.state, { temperature: data.temperature });
        return;
      case 'climate.set_hvac_mode': {
        const mode = String(data.hvac_mode);
        const action = mode === 'off' ? 'off' : mode === 'cool' ? 'cooling' : mode === 'heat' ? 'heating' : 'idle';
        this.patch(id, mode, { hvac_action: action });
        return;
      }
      case 'cover.open_cover':
        this.patch(id, 'open', a.current_position != null ? { current_position: 100 } : {});
        return;
      case 'cover.close_cover':
        this.patch(id, 'closed', a.current_position != null ? { current_position: 0 } : {});
        return;
      case 'cover.stop_cover':
        return;
      case 'cover.set_cover_position': {
        const p = Number(data.position);
        this.patch(id, p > 0 ? 'open' : 'closed', { current_position: p });
        return;
      }
      case 'media_player.media_play_pause':
        this.patch(id, e.state === 'playing' ? 'paused' : 'playing', {});
        return;
      case 'media_player.media_play':
        this.patch(id, 'playing', {});
        return;
      case 'media_player.media_pause':
        this.patch(id, 'paused', {});
        return;
      case 'media_player.media_next_track':
      case 'media_player.media_previous_track': {
        const titles = ['Interstellar', 'Dune', 'Arrival', 'Blade Runner 2049', 'The Martian'];
        this.patch(id, 'playing', { media_title: titles[Math.floor(Math.random() * titles.length)] });
        return;
      }
      case 'media_player.volume_set':
        this.patch(id, e.state, { volume_level: data.volume_level });
        return;
      case 'media_player.volume_mute':
        this.patch(id, e.state, { is_volume_muted: data.is_volume_muted });
        return;
      case 'lock.lock':
        this.patch(id, 'locked', {});
        return;
      case 'lock.unlock':
        this.patch(id, 'unlocked', {});
        return;
      case 'vacuum.start':
        this.patch(id, 'cleaning', {});
        return;
      case 'vacuum.stop':
      case 'vacuum.pause':
        this.patch(id, 'idle', {});
        return;
      case 'cover.toggle':
        this.patch(id, e.state === 'closed' ? 'open' : 'closed', a.current_position != null ? { current_position: e.state === 'closed' ? 100 : 0 } : {});
        return;
      case 'vacuum.return_to_base':
        this.patch(id, 'docked', {});
        return;
      case 'scene.turn_on':
      case 'input_button.press':
      case 'button.press':
        this.patch(id, iso(), {});
        return;
      case 'script.turn_on':
        this.patch(id, 'on', {});
        setTimeout(() => {
          this.patch(id, 'off', {});
          this.emitEntities();
        }, 1500);
        return;
      case 'input_number.set_value':
        this.patch(id, String(data.value), {});
        return;
      case 'input_select.select_option':
        this.patch(id, String(data.option), {});
        return;
      case 'input_text.set_value':
        this.patch(id, String(data.value), {});
        return;
      case 'input_datetime.set_datetime': {
        const v = data.datetime ?? [data.date, data.time].filter(Boolean).join(' ');
        this.patch(id, String(v), {});
        return;
      }
      case 'counter.increment':
      case 'counter.decrement': {
        const step = Number(a.step ?? 1) * (service === 'increment' ? 1 : -1);
        let v = Number(e.state) + step;
        if (a.maximum != null) v = Math.min(v, Number(a.maximum));
        if (a.minimum != null) v = Math.max(v, Number(a.minimum));
        this.patch(id, String(v), {});
        return;
      }
      case 'counter.reset':
        this.patch(id, String(a.initial ?? 0), {});
        return;
      case 'timer.start': {
        const [h, m, s] = String(e.state === 'paused' ? a.remaining : a.duration).split(':').map(Number);
        const finishes = new Date(Date.now() + ((h * 60 + m) * 60 + s) * 1000).toISOString();
        this.patch(id, 'active', { finishes_at: finishes });
        return;
      }
      case 'timer.pause': {
        const left = Math.max(0, Math.round((new Date(a.finishes_at).getTime() - Date.now()) / 1000));
        const pad = (n: number) => String(n).padStart(2, '0');
        this.patch(id, 'paused', { remaining: `${Math.floor(left / 3600)}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`, finishes_at: undefined });
        return;
      }
      case 'timer.cancel':
      case 'timer.finish':
        this.patch(id, 'idle', { finishes_at: undefined, remaining: a.duration });
        return;
    }
    throw new Error(`El modo demo no simula ${domain}.${service}`);
  }

  renderTemplate(template: string, cb: (r: TemplateResult) => void) {
    const run = () => cb(this.evaluate(template));
    this.templateListeners.add(run);
    setTimeout(run, 50);
    return () => {
      this.templateListeners.delete(run);
    };
  }

  async getHistory(entityId: string, hours: number): Promise<HistoryPoint[]> {
    await delay(200);
    const e = this.entities[entityId];
    const base = Number(e?.state);
    if (!Number.isFinite(base)) return [];
    const now = Date.now();
    const points: HistoryPoint[] = [];
    const n = 96;
    const amp = Math.max(Math.abs(base) * 0.08, 0.6);
    for (let i = 0; i <= n; i++) {
      const t = now - hours * 3600_000 * (1 - i / n);
      const hour = new Date(t).getHours() + new Date(t).getMinutes() / 60;
      const v = base + amp * Math.sin(((hour - 9) / 24) * Math.PI * 2) + (Math.random() - 0.5) * amp * 0.25;
      points.push({ t, v: Number(v.toFixed(2)) });
    }
    points[n].v = base;
    return points;
  }

  private uniqueId(domain: string, name: string) {
    const base = slugify(name) || domain;
    let id = base;
    for (let i = 2; this.entities[`${domain}.${id}`]; i++) id = `${base}_${i}`;
    return id;
  }

  async createHelper(domain: HelperDomain, config: Attrs) {
    await delay(300);
    const name = String(config.name ?? '').trim();
    if (!name) throw new Error('El nombre es obligatorio');
    const id = this.uniqueId(domain, name);
    const entityId = `${domain}.${id}`;
    const attrs: Attrs = { friendly_name: name, editable: true };
    if (config.icon) attrs.icon = config.icon;
    let state = '';
    switch (domain) {
      case 'input_boolean':
        state = config.initial ? 'on' : 'off';
        break;
      case 'input_button':
        state = 'unknown';
        break;
      case 'input_number':
        Object.assign(attrs, { min: config.min, max: config.max, step: config.step, mode: config.mode, unit_of_measurement: config.unit_of_measurement });
        state = String(config.initial ?? config.min);
        break;
      case 'input_select':
        attrs.options = config.options;
        state = String((config.options as string[])[0]);
        break;
      case 'input_text':
        Object.assign(attrs, { min: config.min, max: config.max, mode: config.mode, pattern: config.pattern });
        state = String(config.initial ?? '');
        break;
      case 'input_datetime': {
        Object.assign(attrs, { has_date: config.has_date, has_time: config.has_time });
        const now = new Date();
        const date = now.toISOString().slice(0, 10);
        state = config.has_date && config.has_time ? `${date} 08:00:00` : config.has_date ? date : '08:00:00';
        break;
      }
      case 'counter':
        Object.assign(attrs, { initial: config.initial, step: config.step, minimum: config.minimum, maximum: config.maximum });
        state = String(config.initial ?? 0);
        break;
      case 'timer':
        Object.assign(attrs, { duration: config.duration, remaining: config.duration });
        state = 'idle';
        break;
    }
    this.entities[entityId] = mk(entityId, state, attrs);
    this.reg.push(regEntry(entityId, null, { platform: domain, unique_id: id }));
    this.emitEntities();
    this.emitRegistries();
    return entityId;
  }

  async createFlowEntry(handler: FlowHandler, step: string, data: Attrs) {
    await delay(400);
    const name = String(data.name ?? '').trim();
    const id = this.uniqueId(step, name);
    const entityId = `${step}.${id}`;
    const attrs: Attrs = { friendly_name: name };
    if (handler === 'template') {
      if (data.unit_of_measurement) attrs.unit_of_measurement = data.unit_of_measurement;
      if (data.device_class) attrs.device_class = data.device_class;
      this.templates.set(entityId, String(data.state));
    } else {
      attrs.entity_id = data.entities;
      this.groups.set(entityId, data.entities as string[]);
    }
    this.entities[entityId] = mk(entityId, 'unknown', attrs);
    this.reg.push(regEntry(entityId, null, { platform: handler, unique_id: id, config_entry_id: `demo_${Date.now()}` }));
    this.emitEntities();
    this.emitRegistries();
    return entityId;
  }

  async updateEntity(entityId: string, changes: EntityChanges) {
    await delay();
    const entry = this.reg.find((r) => r.entity_id === entityId);
    if (!entry) throw new Error('La entidad no está en el registro');
    Object.assign(entry, changes);
    const e = this.entities[entityId];
    if (e && 'icon' in changes) this.patch(entityId, e.state, { icon: changes.icon || undefined });
    if (e && 'name' in changes && changes.name) this.patch(entityId, e.state, { friendly_name: changes.name });
    this.emitRegistries();
    this.emitEntities();
  }

  async deleteEntity(entry: EntityRegistryEntry) {
    await delay();
    this.reg = this.reg.filter((r) => r.entity_id !== entry.entity_id);
    delete this.entities[entry.entity_id];
    this.automations.delete(entry.entity_id);
    this.templates.delete(entry.entity_id);
    this.groups.delete(entry.entity_id);
    this.scenes.delete(entry.entity_id);
    this.scripts.delete(entry.entity_id);
    this.emitRegistries();
    this.emitEntities();
  }

  async createArea(name: string, icon?: string | null) {
    await delay();
    let area_id = slugify(name) || 'area';
    while (this.areas.some((a) => a.area_id === area_id)) area_id += '_2';
    const area: Area = { area_id, name, icon: icon ?? null };
    this.areas.push(area);
    this.emitRegistries();
    return area;
  }

  async getAutomationConfig(entityId: string) {
    await delay(150);
    const cfg = this.automations.get(entityId);
    return cfg ? structuredClone(cfg) : null;
  }

  async saveAutomation(config: AutomationConfig) {
    await delay(350);
    const id = config.id ?? String(Date.now());
    const alias = config.alias?.trim() || 'Automatización';
    const full = { ...structuredClone(config), id };
    const existing = Object.values(this.entities).find((e) => domainOf(e.entity_id) === 'automation' && e.attributes.id === id);
    let entityId: string;
    if (existing) {
      entityId = existing.entity_id;
      this.patch(entityId, existing.state, { friendly_name: alias, mode: config.mode });
    } else {
      entityId = `automation.${this.uniqueId('automation', alias)}`;
      this.entities[entityId] = mk(entityId, 'on', { friendly_name: alias, id, mode: config.mode, last_triggered: null, current: 0 });
      this.reg.push(regEntry(entityId, null, { platform: 'automation', unique_id: id }));
      this.emitRegistries();
    }
    this.automations.set(entityId, full);
    this.emitEntities();
    return entityId;
  }

  async saveScene(config: SceneConfig) {
    await delay(350);
    const name = config.name.trim() || 'Escena';
    const id = config.id ?? String(Date.now());
    const existing = this.reg.find((r) => r.platform === 'homeassistant' && r.unique_id === id);
    const entityId = existing?.entity_id ?? `scene.${this.uniqueId('scene', name)}`;
    const attrs: Attrs = { friendly_name: name, id, entity_id: Object.keys(config.entities), ...(config.icon ? { icon: config.icon } : {}) };
    if (existing && this.entities[entityId]) this.patch(entityId, this.entities[entityId].state, attrs);
    else {
      this.entities[entityId] = mk(entityId, 'unknown', attrs);
      this.reg.push(regEntry(entityId, null, { platform: 'homeassistant', unique_id: id }));
      this.emitRegistries();
    }
    this.scenes.set(entityId, structuredClone(config.entities));
    this.emitEntities();
    return entityId;
  }

  async deleteAutomation(configId: string) {
    const entry = this.reg.find((r) => r.platform === 'automation' && r.unique_id === configId);
    if (!entry) throw new Error('La automatización no existe');
    await this.deleteEntity(entry);
  }

  private dashboards: Dashboard[] = structuredClone(DEMO_DASHBOARDS);
  private dashboardConfigs: Record<string, LovelaceConfig> = structuredClone(DEMO_CONFIGS);

  async listDashboards() {
    await delay();
    return structuredClone(this.dashboards);
  }

  async createDashboard(input: DashboardInput & { url_path: string }) {
    await delay(250);
    if (this.dashboards.some((d) => d.url_path === input.url_path)) throw new Error('Ya existe un panel con esa dirección');
    const d: Dashboard = { id: input.url_path.replace(/-/g, '_'), mode: 'storage', ...input, icon: input.icon ?? null };
    this.dashboards.push(d);
    return structuredClone(d);
  }

  async updateDashboard(id: string, input: Partial<DashboardInput>) {
    await delay();
    const d = this.dashboards.find((x) => x.id === id);
    if (!d) throw new Error('El panel no existe');
    Object.assign(d, input);
    return structuredClone(d);
  }

  async deleteDashboard(id: string) {
    await delay();
    const d = this.dashboards.find((x) => x.id === id);
    if (!d) throw new Error('El panel no existe');
    this.dashboards = this.dashboards.filter((x) => x.id !== id);
    delete this.dashboardConfigs[d.url_path];
  }

  async getDashboardConfig(urlPath: string | null) {
    await delay(200);
    const cfg = this.dashboardConfigs[urlPath ?? '__default'];
    return cfg ? structuredClone(cfg) : null;
  }

  async saveDashboardConfig(urlPath: string | null, config: LovelaceConfig) {
    await delay(250);
    if (urlPath && this.dashboards.find((d) => d.url_path === urlPath)?.mode === 'yaml') throw new Error('Este panel está en YAML y no se puede modificar desde la interfaz');
    this.dashboardConfigs[urlPath ?? '__default'] = structuredClone(config);
  }

  async listNotifyServices() {
    return ['notify.mobile_app_celular'];
  }

  subscribeNotifications(cb: (n: { title?: string; message: string }) => void) {
    this.notifyListeners.add(cb);
    return () => {
      this.notifyListeners.delete(cb);
    };
  }

  close() {
    clearInterval(this.tick);
    this.notifyListeners.clear();
    this.entityListeners.clear();
    this.regListeners.clear();
    this.templateListeners.clear();
  }
}
