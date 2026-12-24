import { createIrClimate, emptySetup, type IrSetup } from './irClimate';
import { itemProblem, parseAction, serializeAction, type ActionItem, type Raw } from './automation';
import type { EntityRegistryEntry, HaClient, HassEntities } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Values = Record<string, any>;

export type FieldDef = { key: string; label: string; help?: string; showIf?: (v: Values) => boolean } & (
  | { kind: 'text'; placeholder?: string }
  | { kind: 'number'; step?: number; placeholder?: string; optional?: boolean }
  | { kind: 'toggle' }
  | { kind: 'segmented'; options: Array<{ value: string; label: string; icon?: string }> }
  | { kind: 'select'; options: Array<{ value: string; label: string }> }
  | { kind: 'options' }
  | { kind: 'duration' }
  | { kind: 'template'; placeholder: string; examples: Array<{ label: string; template: string }> }
  | { kind: 'entities'; domainKey: string }
  | { kind: 'scene' }
  | { kind: 'script' }
  | { kind: 'ir_climate' }
);

export interface Creatable {
  id: string;
  group: 'Controles' | 'Utilidades' | 'Avanzado';
  title: string;
  description: string;
  examples: string;
  icon: string;
  iconSuggestions: string[];
  defaults: Values;
  fields: FieldDef[];
  /** Dominio de la entidad resultante (para mostrar el entity_id que se va a crear). */
  resultDomain: (v: Values) => string;
  validate: (v: Values) => string | null;
  /** Estado simulado para la vista previa. */
  preview: (v: Values, entities: HassEntities) => { state: string; attributes: Values };
  /** El ícono va en la creación si el tipo lo soporta; si no, se aplica después vía registro. */
  iconOnCreate: boolean;
  /** Crea la entidad, o la actualiza si viene `entry` (solo los tipos con `load`). */
  create: (client: HaClient, name: string, icon: string | null, v: Values, entry?: EntityRegistryEntry) => Promise<string>;
  /** Lee lo guardado de una entidad existente para editarla. Sin esto, el tipo solo se puede crear. */
  load?: (client: HaClient, entry: EntityRegistryEntry) => Promise<{ name: string; icon: string | null; values: Values } | null>;
  /** Es un template: la vista previa usa render_template en vivo. */
  live?: boolean;
}

const withIcon = (icon: string | null) => (icon ? { icon } : {});
type ScriptConfigRaw = { alias?: string; icon?: string; mode?: string; sequence?: Raw[] | Raw } & Raw;
const num = (v: unknown) => (v === '' || v == null ? undefined : Number(v));

const SENSOR_CLASSES = [
  { value: '', label: 'Ninguna' },
  { value: 'temperature', label: 'Temperatura' },
  { value: 'humidity', label: 'Humedad' },
  { value: 'power', label: 'Potencia' },
  { value: 'energy', label: 'Energía' },
  { value: 'battery', label: 'Batería' },
  { value: 'illuminance', label: 'Iluminación' },
  { value: 'monetary', label: 'Dinero' },
  { value: 'duration', label: 'Duración' },
];

const BINARY_CLASSES = [
  { value: '', label: 'Ninguna' },
  { value: 'door', label: 'Puerta' },
  { value: 'window', label: 'Ventana' },
  { value: 'motion', label: 'Movimiento' },
  { value: 'presence', label: 'Presencia' },
  { value: 'problem', label: 'Problema' },
  { value: 'running', label: 'En marcha' },
  { value: 'power', label: 'Energía' },
];

const GROUP_TYPES = [
  { value: 'light', label: 'Luces', icon: 'mdi:lightbulb-group' },
  { value: 'switch', label: 'Enchufes', icon: 'mdi:power-plug' },
  { value: 'cover', label: 'Persianas', icon: 'mdi:window-shutter' },
  { value: 'fan', label: 'Ventiladores', icon: 'mdi:fan' },
  { value: 'binary_sensor', label: 'Sensores', icon: 'mdi:door' },
];

export const CREATABLES: Creatable[] = [
  {
    id: 'scene',
    group: 'Utilidades',
    title: 'Escena',
    description: 'Guardá cómo querés que queden las luces y los dispositivos, y aplicalo con un toque.',
    examples: 'Living rojo · Cena · Modo cine',
    icon: 'mdi:palette',
    iconSuggestions: ['mdi:palette', 'mdi:lightbulb-group', 'mdi:movie-open', 'mdi:silverware-fork-knife', 'mdi:weather-night', 'mdi:party-popper', 'mdi:sofa'],
    defaults: { entities: {} },
    fields: [{ key: 'entities', label: 'Dispositivos', kind: 'scene' }],
    resultDomain: () => 'scene',
    validate: (v) => (Object.keys(v.entities).length === 0 ? 'Agregá al menos un dispositivo.' : null),
    preview: () => ({ state: 'unknown', attributes: {} }),
    iconOnCreate: true,
    create: (c, name, icon, v, entry) => c.saveScene({ ...(entry ? { id: entry.unique_id! } : {}), name, ...withIcon(icon), entities: v.entities }),
    load: async (c, entry) => {
      const cfg = await c.getSceneConfig(entry);
      return cfg && { name: cfg.name ?? '', icon: cfg.icon ?? null, values: { entities: cfg.entities ?? {} } };
    },
  },
  {
    id: 'script',
    group: 'Utilidades',
    title: 'Script',
    description: 'Una lista de pasos que se hacen en orden con un toque: activar escenas, prender o apagar cosas, esperar, avisar.',
    examples: 'Bajar cortinas y luces de cena · Me voy a dormir · Llegué a casa',
    icon: 'mdi:script-text-play',
    iconSuggestions: ['mdi:script-text-play', 'mdi:play-circle', 'mdi:silverware-fork-knife', 'mdi:weather-night', 'mdi:home-import-outline', 'mdi:exit-run', 'mdi:movie-open', 'mdi:roller-shade-closed'],
    defaults: { actions: [] },
    fields: [{ key: 'actions', label: 'Pasos', kind: 'script' }],
    resultDomain: () => 'script',
    validate: (v) => {
      const actions = v.actions as ActionItem[];
      if (!actions.length) return 'Agregá al menos un paso.';
      return actions.some((a) => itemProblem(a)) ? 'Hay pasos incompletos (marcados en amarillo).' : null;
    },
    preview: () => ({ state: 'off', attributes: {} }),
    iconOnCreate: true,
    create: (c, name, icon, v, entry) =>
      c.saveScript(
        { ...(v.extra as Raw), alias: name, ...withIcon(icon), mode: v.mode ?? 'single', sequence: (v.actions as ActionItem[]).map(serializeAction) },
        entry?.unique_id ?? undefined,
      ),
    load: async (c, entry) => {
      const cfg = await c.getScriptConfig(entry);
      if (!cfg) return null;
      // Lo que el editor no maneja (description, fields, variables…) se conserva tal cual al guardar.
      const { alias, icon, mode, sequence, ...extra } = cfg as ScriptConfigRaw;
      const steps = Array.isArray(sequence) ? sequence : sequence ? [sequence] : [];
      return { name: alias ?? '', icon: icon ?? null, values: { actions: steps.map(parseAction), mode: mode ?? 'single', extra } };
    },
  },
  {
    id: 'ir_climate',
    group: 'Controles',
    title: 'Aire acondicionado (Broadlink)',
    description: 'Controlá un aire por infrarrojo: modo, temperatura, ventilador y oscilación, con los códigos de tu modelo.',
    examples: 'Aire del living · Aire del dormitorio',
    icon: 'mdi:air-conditioner',
    iconSuggestions: ['mdi:air-conditioner', 'mdi:snowflake', 'mdi:thermostat', 'mdi:fan', 'mdi:sofa', 'mdi:bed'],
    defaults: { setup: emptySetup() },
    fields: [{ key: 'setup', label: 'Aire', kind: 'ir_climate' }],
    resultDomain: () => 'climate',
    validate: (v) => {
      const s = v.setup as IrSetup;
      if (!s.remote) return 'Elegí el Broadlink.';
      if (!s.file) return 'Elegí tu modelo o aprendé los códigos de tu control.';
      if (!s.modes.length) return 'Elegí al menos un modo.';
      return null;
    },
    preview: (v) => {
      const s = v.setup as IrSetup;
      const f = s.file;
      return {
        state: s.modes.includes('cool') ? 'cool' : (s.modes[0] ?? 'off'),
        attributes: { temperature: f ? Math.min(f.maxTemperature, Math.max(f.minTemperature, 24)) : 24, hvac_modes: ['off', ...s.modes] },
      };
    },
    iconOnCreate: true,
    create: (c, name, icon, v) => createIrClimate(c, name, icon, v.setup as IrSetup),
  },
  {
    id: 'input_boolean',
    group: 'Controles',
    title: 'Interruptor',
    description: 'Un sí/no que podés prender y apagar, ideal para modos de la casa.',
    examples: 'Modo vacaciones · Modo invitados · No molestar',
    icon: 'mdi:toggle-switch',
    iconSuggestions: ['mdi:toggle-switch', 'mdi:palm-tree', 'mdi:account-group', 'mdi:sleep', 'mdi:bell-off', 'mdi:home-export-outline', 'mdi:party-popper'],
    defaults: { initial: false },
    fields: [{ key: 'initial', label: 'Empieza encendido', kind: 'toggle', help: 'Estado inicial al crear el interruptor.' }],
    resultDomain: () => 'input_boolean',
    validate: () => null,
    preview: (v) => ({ state: v.initial ? 'on' : 'off', attributes: {} }),
    iconOnCreate: true,
    create: (c, name, icon, v) => c.createHelper('input_boolean', { name, ...withIcon(icon), ...(v.initial ? { initial: true } : {}) }),
  },
  {
    id: 'input_button',
    group: 'Controles',
    title: 'Botón',
    description: 'Un botón para disparar automatizaciones con un toque.',
    examples: 'Timbre virtual · Regué las plantas · Saqué la basura',
    icon: 'mdi:gesture-tap-button',
    iconSuggestions: ['mdi:gesture-tap-button', 'mdi:bell', 'mdi:watering-can', 'mdi:trash-can', 'mdi:dog', 'mdi:check-circle'],
    defaults: {},
    fields: [],
    resultDomain: () => 'input_button',
    validate: () => null,
    preview: () => ({ state: 'unknown', attributes: {} }),
    iconOnCreate: true,
    create: (c, name, icon) => c.createHelper('input_button', { name, ...withIcon(icon) }),
  },
  {
    id: 'input_number',
    group: 'Controles',
    title: 'Número',
    description: 'Un valor numérico que se ajusta con un deslizador o se escribe.',
    examples: 'Temperatura deseada · Brillo nocturno · Minutos de riego',
    icon: 'mdi:ray-vertex',
    iconSuggestions: ['mdi:ray-vertex', 'mdi:thermometer', 'mdi:brightness-6', 'mdi:timer-outline', 'mdi:water', 'mdi:volume-high'],
    defaults: { min: 0, max: 100, step: 1, unit: '', mode: 'slider' },
    fields: [
      { key: 'mode', label: 'Se muestra como', kind: 'segmented', options: [{ value: 'slider', label: 'Deslizador', icon: 'mdi:tune-variant' }, { value: 'box', label: 'Campo numérico', icon: 'mdi:numeric' }] },
      { key: 'min', label: 'Mínimo', kind: 'number' },
      { key: 'max', label: 'Máximo', kind: 'number' },
      { key: 'step', label: 'Paso', kind: 'number', step: 0.1, help: 'De a cuánto cambia el valor.' },
      { key: 'unit', label: 'Unidad', kind: 'text', placeholder: '°C, %, min… (opcional)' },
    ],
    resultDomain: () => 'input_number',
    validate: (v) => {
      if ([v.min, v.max, v.step].some((x) => x === '' || !Number.isFinite(Number(x)))) return 'Completá mínimo, máximo y paso.';
      if (Number(v.min) >= Number(v.max)) return 'El mínimo tiene que ser menor que el máximo.';
      if (Number(v.step) <= 0) return 'El paso tiene que ser mayor que cero.';
      return null;
    },
    preview: (v) => ({ state: String(v.min), attributes: { min: Number(v.min), max: Number(v.max), step: Number(v.step), mode: v.mode, unit_of_measurement: v.unit || undefined } }),
    iconOnCreate: true,
    create: (c, name, icon, v) =>
      c.createHelper('input_number', {
        name,
        ...withIcon(icon),
        min: Number(v.min),
        max: Number(v.max),
        step: Number(v.step),
        mode: v.mode,
        ...(v.unit ? { unit_of_measurement: v.unit } : {}),
      }),
  },
  {
    id: 'input_select',
    group: 'Controles',
    title: 'Lista de opciones',
    description: 'Elegí una opción entre varias. Perfecto para escenas o estados.',
    examples: 'Modo de la casa: En casa / Fuera / Durmiendo',
    icon: 'mdi:format-list-bulleted',
    iconSuggestions: ['mdi:format-list-bulleted', 'mdi:home', 'mdi:palette', 'mdi:account', 'mdi:weather-night'],
    defaults: { options: ['', ''] },
    fields: [{ key: 'options', label: 'Opciones', kind: 'options', help: 'Presioná Enter para agregar otra.' }],
    resultDomain: () => 'input_select',
    validate: (v) => {
      const opts = (v.options as string[]).map((o) => o.trim()).filter(Boolean);
      if (opts.length < 2) return 'Agregá al menos dos opciones.';
      if (new Set(opts).size !== opts.length) return 'Hay opciones repetidas.';
      return null;
    },
    preview: (v) => {
      const opts = (v.options as string[]).map((o) => o.trim()).filter(Boolean);
      return { state: opts[0] ?? '—', attributes: { options: opts } };
    },
    iconOnCreate: true,
    create: (c, name, icon, v) => c.createHelper('input_select', { name, ...withIcon(icon), options: (v.options as string[]).map((o) => o.trim()).filter(Boolean) }),
  },
  {
    id: 'input_text',
    group: 'Controles',
    title: 'Texto',
    description: 'Un campo de texto libre que podés usar en notificaciones o automatizaciones.',
    examples: 'Mensaje del día · Nota para la familia',
    icon: 'mdi:form-textbox',
    iconSuggestions: ['mdi:form-textbox', 'mdi:message-text', 'mdi:note-text', 'mdi:information'],
    defaults: { max: 100, mode: 'text' },
    fields: [
      { key: 'mode', label: 'Tipo', kind: 'segmented', options: [{ value: 'text', label: 'Texto' }, { value: 'password', label: 'Contraseña' }] },
      { key: 'max', label: 'Largo máximo', kind: 'number', help: 'Home Assistant permite hasta 255 caracteres.' },
    ],
    resultDomain: () => 'input_text',
    validate: (v) => (Number(v.max) < 1 || Number(v.max) > 255 ? 'El largo máximo debe estar entre 1 y 255.' : null),
    preview: (v) => ({ state: '', attributes: { mode: v.mode, max: Number(v.max) } }),
    iconOnCreate: true,
    create: (c, name, icon, v) => c.createHelper('input_text', { name, ...withIcon(icon), min: 0, max: Number(v.max), mode: v.mode }),
  },
  {
    id: 'input_datetime',
    group: 'Controles',
    title: 'Fecha y hora',
    description: 'Guardá una hora o fecha para usarla en automatizaciones.',
    examples: 'Hora del despertador · Vencimiento del seguro',
    icon: 'mdi:calendar-clock',
    iconSuggestions: ['mdi:alarm', 'mdi:calendar', 'mdi:clock-outline', 'mdi:calendar-clock', 'mdi:weather-sunset-up'],
    defaults: { what: 'time' },
    fields: [
      {
        key: 'what',
        label: 'Qué guarda',
        kind: 'segmented',
        options: [
          { value: 'time', label: 'Hora', icon: 'mdi:clock-outline' },
          { value: 'date', label: 'Fecha', icon: 'mdi:calendar' },
          { value: 'both', label: 'Ambas', icon: 'mdi:calendar-clock' },
        ],
      },
    ],
    resultDomain: () => 'input_datetime',
    validate: () => null,
    preview: (v) => ({
      state: v.what === 'time' ? '07:30:00' : v.what === 'date' ? new Date().toISOString().slice(0, 10) : `${new Date().toISOString().slice(0, 10)} 07:30:00`,
      attributes: { has_date: v.what !== 'time', has_time: v.what !== 'date' },
    }),
    iconOnCreate: true,
    create: (c, name, icon, v) => c.createHelper('input_datetime', { name, ...withIcon(icon), has_date: v.what !== 'time', has_time: v.what !== 'date' }),
  },
  {
    id: 'counter',
    group: 'Utilidades',
    title: 'Contador',
    description: 'Lleva la cuenta de algo. Tocá la tarjeta para sumar.',
    examples: 'Vasos de agua · Veces que se abrió la puerta · Pastillas',
    icon: 'mdi:counter',
    iconSuggestions: ['mdi:counter', 'mdi:cup-water', 'mdi:pill', 'mdi:door-open', 'mdi:coffee'],
    defaults: { initial: 0, step: 1, minimum: '', maximum: '' },
    fields: [
      { key: 'initial', label: 'Valor inicial', kind: 'number' },
      { key: 'step', label: 'Paso', kind: 'number', help: 'Cuánto suma o resta cada vez.' },
      { key: 'minimum', label: 'Mínimo', kind: 'number', optional: true, placeholder: 'Sin límite' },
      { key: 'maximum', label: 'Máximo', kind: 'number', optional: true, placeholder: 'Sin límite' },
    ],
    resultDomain: () => 'counter',
    validate: (v) => {
      if (!(Number(v.step) > 0)) return 'El paso tiene que ser mayor que cero.';
      if (v.minimum !== '' && v.maximum !== '' && Number(v.minimum) >= Number(v.maximum)) return 'El mínimo tiene que ser menor que el máximo.';
      return null;
    },
    preview: (v) => ({ state: String(Number(v.initial) || 0), attributes: { step: Number(v.step) } }),
    iconOnCreate: true,
    create: (c, name, icon, v) =>
      c.createHelper('counter', {
        name,
        ...withIcon(icon),
        initial: Number(v.initial) || 0,
        step: Number(v.step) || 1,
        restore: true,
        ...(num(v.minimum) != null ? { minimum: num(v.minimum) } : {}),
        ...(num(v.maximum) != null ? { maximum: num(v.maximum) } : {}),
      }),
  },
  {
    id: 'timer',
    group: 'Utilidades',
    title: 'Temporizador',
    description: 'Una cuenta regresiva que puede disparar automatizaciones al terminar.',
    examples: 'Huevos duros · Riego · Lavarropas',
    icon: 'mdi:timer-outline',
    iconSuggestions: ['mdi:timer-outline', 'mdi:egg', 'mdi:sprinkler-variant', 'mdi:washing-machine', 'mdi:pot-steam'],
    defaults: { duration: '00:10:00', restore: true },
    fields: [
      { key: 'duration', label: 'Duración', kind: 'duration' },
      { key: 'restore', label: 'Recordar al reiniciar Home Assistant', kind: 'toggle' },
    ],
    resultDomain: () => 'timer',
    validate: (v) => (v.duration === '00:00:00' ? 'La duración tiene que ser mayor que cero.' : null),
    preview: (v) => ({ state: 'idle', attributes: { duration: v.duration, remaining: v.duration } }),
    iconOnCreate: true,
    create: (c, name, icon, v) => c.createHelper('timer', { name, ...withIcon(icon), duration: v.duration, restore: !!v.restore }),
  },
  {
    id: 'template_sensor',
    group: 'Avanzado',
    title: 'Sensor calculado',
    description: 'Un sensor cuyo valor sale de una fórmula sobre otras entidades.',
    examples: 'Promedio de temperaturas · Consumo en $ · Diferencia interior/exterior',
    icon: 'mdi:function-variant',
    iconSuggestions: ['mdi:function-variant', 'mdi:thermometer', 'mdi:flash', 'mdi:cash', 'mdi:chart-line'],
    defaults: { state: '', unit: '', device_class: '' },
    live: true,
    fields: [
      {
        key: 'state',
        label: 'Fórmula',
        kind: 'template',
        help: 'Usa plantillas de Home Assistant (Jinja). Insertá entidades con el botón.',
        placeholder: "{{ states('sensor.temperatura') | float * 2 }}",
        examples: [
          { label: 'Valor de otra entidad', template: "{{ states('sensor.temperatura') }}" },
          { label: 'Promedio de dos', template: "{{ ((states('sensor.a') | float + states('sensor.b') | float) / 2) | round(1) }}" },
          { label: 'Luces encendidas', template: "{{ states.light | selectattr('state', 'eq', 'on') | list | count }}" },
        ],
      },
      { key: 'unit', label: 'Unidad', kind: 'text', placeholder: '°C, W, $… (opcional)' },
      { key: 'device_class', label: 'Tipo de medición', kind: 'select', options: SENSOR_CLASSES, help: 'Ayuda a Home Assistant a mostrar e historizar bien el valor.' },
    ],
    resultDomain: () => 'sensor',
    validate: (v) => (!String(v.state).trim() ? 'Escribí la fórmula del sensor.' : null),
    preview: (v) => ({ state: '', attributes: { unit_of_measurement: v.unit || undefined, device_class: v.device_class || undefined } }),
    iconOnCreate: false,
    create: (c, name, _icon, v) =>
      c.createFlowEntry('template', 'sensor', {
        name,
        state: v.state,
        ...(v.unit ? { unit_of_measurement: v.unit } : {}),
        ...(v.device_class ? { device_class: v.device_class } : {}),
      }),
  },
  {
    id: 'template_binary_sensor',
    group: 'Avanzado',
    title: 'Condición sí/no',
    description: 'Un sensor que está encendido cuando se cumple una condición.',
    examples: 'Alguien en casa · Hace calor afuera · Todo cerrado',
    icon: 'mdi:check-decagram',
    iconSuggestions: ['mdi:check-decagram', 'mdi:home-account', 'mdi:alert', 'mdi:shield-check', 'mdi:weather-sunny'],
    defaults: { state: '', device_class: '' },
    live: true,
    fields: [
      {
        key: 'state',
        label: 'Condición',
        kind: 'template',
        help: 'Tiene que dar verdadero (True) o falso (False).',
        placeholder: "{{ states('sensor.exterior_temperatura') | float > 25 }}",
        examples: [
          { label: 'Mayor que', template: "{{ states('sensor.temperatura') | float > 25 }}" },
          { label: 'Es igual a', template: "{{ is_state('lock.puerta', 'locked') }}" },
          { label: 'Ambas a la vez', template: "{{ is_state('light.a', 'on') and is_state('light.b', 'on') }}" },
        ],
      },
      { key: 'device_class', label: 'Tipo', kind: 'select', options: BINARY_CLASSES },
    ],
    resultDomain: () => 'binary_sensor',
    validate: (v) => (!String(v.state).trim() ? 'Escribí la condición.' : null),
    preview: (v) => ({ state: 'off', attributes: { device_class: v.device_class || undefined } }),
    iconOnCreate: false,
    create: (c, name, _icon, v) => c.createFlowEntry('template', 'binary_sensor', { name, state: v.state, ...(v.device_class ? { device_class: v.device_class } : {}) }),
  },
  {
    id: 'group',
    group: 'Avanzado',
    title: 'Grupo',
    description: 'Controlá varias entidades como si fueran una sola.',
    examples: 'Todas las luces del living · Persianas de la planta alta',
    icon: 'mdi:select-group',
    iconSuggestions: ['mdi:lightbulb-group', 'mdi:select-group', 'mdi:window-shutter', 'mdi:power-plug', 'mdi:home'],
    defaults: { group_type: 'light', entities: [], hide_members: false },
    fields: [
      { key: 'group_type', label: 'Qué agrupa', kind: 'segmented', options: GROUP_TYPES },
      { key: 'entities', label: 'Miembros', kind: 'entities', domainKey: 'group_type' },
      { key: 'hide_members', label: 'Ocultar los miembros', kind: 'toggle', help: 'Sólo se mostrará el grupo en los paneles.' },
    ],
    resultDomain: (v) => v.group_type,
    validate: (v) => ((v.entities as string[]).length < 2 ? 'Elegí al menos dos entidades.' : null),
    preview: (v, entities) => {
      const members = (v.entities as string[]).map((id) => entities[id]).filter(Boolean);
      const anyOn = members.some((m) => ['on', 'open'].includes(m.state));
      const state = v.group_type === 'cover' ? (anyOn ? 'open' : 'closed') : anyOn ? 'on' : 'off';
      const lights = members.filter((m) => m.attributes.brightness != null);
      const brightness = lights.length ? lights.reduce((a, m) => a + m.attributes.brightness, 0) / lights.length : undefined;
      return { state, attributes: { entity_id: v.entities, brightness, supported_color_modes: ['brightness'] } };
    },
    iconOnCreate: false,
    create: (c, name, _icon, v) =>
      c.createFlowEntry('group', v.group_type, {
        name,
        entities: v.entities,
        hide_members: !!v.hide_members,
        ...(v.group_type === 'binary_sensor' ? { all: false } : {}),
      }),
  },
];
