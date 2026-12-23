/* eslint-disable @typescript-eslint/no-explicit-any */
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import type { AutomationConfig } from './automation';
import type { Dashboard, DashboardInput, LovelaceConfig } from './lovelace';

export type { HassEntities, HassEntity };

export interface Area {
  area_id: string;
  name: string;
  icon?: string | null;
  floor_id?: string | null;
}

export interface EntityRegistryEntry {
  entity_id: string;
  name: string | null;
  icon: string | null;
  area_id: string | null;
  device_id: string | null;
  platform: string;
  unique_id?: string;
  config_entry_id: string | null;
  hidden_by: string | null;
  disabled_by: string | null;
  original_name?: string | null;
  entity_category?: string | null;
}

export interface Device {
  id: string;
  name: string | null;
  name_by_user: string | null;
  area_id: string | null;
  manufacturer?: string | null;
  model?: string | null;
}

export interface Registries {
  areas: Area[];
  entities: EntityRegistryEntry[];
  devices: Device[];
}

export interface TemplateResult {
  result?: string;
  error?: string;
}

export interface HistoryPoint {
  t: number;
  v: number;
}

export interface EntityChanges {
  name?: string | null;
  icon?: string | null;
  area_id?: string | null;
  hidden_by?: 'user' | null;
}

/** Escena en el formato de scenes.yaml: estado deseado por entidad ({ state: 'on', brightness: 255, rgb_color: [...] }). */
/** Script de Home Assistant (scripts.yaml): una secuencia de acciones que se ejecutan en orden. */
export interface ScriptConfig {
  alias: string;
  icon?: string;
  description?: string;
  mode?: 'single' | 'restart' | 'queued' | 'parallel';
  sequence: Array<Record<string, unknown>>;
}

export interface SceneConfig {
  id?: string;
  name: string;
  icon?: string;
  entities: Record<string, Record<string, unknown>>;
}

/** Escena creada desde el editor de Home Assistant (o desde esta app): se puede borrar por la API. */
export const isEditableScene = (entry: EntityRegistryEntry) => entry.platform === 'homeassistant' && entry.entity_id.startsWith('scene.') && !!entry.unique_id;

export const HELPER_DOMAINS = [
  'input_boolean',
  'input_number',
  'input_select',
  'input_text',
  'input_datetime',
  'input_button',
  'counter',
  'timer',
] as const;
export type HelperDomain = (typeof HELPER_DOMAINS)[number];

export const FLOW_HANDLERS = ['template', 'group'] as const;
export type FlowHandler = (typeof FLOW_HANDLERS)[number];

/** Abstracción sobre Home Assistant: la implementan el cliente real y el modo demo. */
export interface HaClient {
  readonly mode: 'real' | 'demo';
  readonly url: string;
  subscribeEntities(cb: (entities: HassEntities) => void): () => void;
  subscribeRegistries(cb: (r: Registries) => void): () => void;
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
    target?: { entity_id: string | string[] },
  ): Promise<void>;
  renderTemplate(template: string, cb: (r: TemplateResult) => void): () => void;
  getHistory(entityId: string, hours: number): Promise<HistoryPoint[]>;
  /** Crea un helper (input_boolean, counter, …) y devuelve el entity_id resultante. */
  createHelper(domain: HelperDomain, config: Record<string, unknown>): Promise<string>;
  /** Crea una entidad por config flow (template, group) y devuelve el entity_id resultante. */
  createFlowEntry(handler: FlowHandler, step: string, data: Record<string, unknown>): Promise<string>;
  updateEntity(entityId: string, changes: EntityChanges): Promise<void>;
  /** options del registro de la entidad (p. ej. options.light.favorite_colors). null si no está registrada. */
  getEntityOptions?(entityId: string): Promise<Record<string, any> | null>;
  deleteEntity(entry: EntityRegistryEntry): Promise<void>;
  createArea(name: string, icon?: string | null): Promise<Area>;
  /** Config de una automatización creada desde la UI (null si está en YAML sin id). */
  getAutomationConfig(entityId: string): Promise<AutomationConfig | null>;
  /** Crea o actualiza una automatización y devuelve su entity_id. */
  saveAutomation(config: AutomationConfig): Promise<string>;
  deleteAutomation(configId: string): Promise<void>;
  /** Crea o actualiza una escena (scenes.yaml) y devuelve su entity_id. */
  saveScene(config: SceneConfig): Promise<string>;
  /** Crea un script (scripts.yaml) y devuelve su entity_id (script.<id>). */
  createScript(config: ScriptConfig): Promise<string>;
  /** Servicios notify.* disponibles (p. ej. notify.mobile_app_celular). */
  listNotifyServices(): Promise<string[]>;
  // ----- Dashboards (Lovelace) -----
  listDashboards(): Promise<Dashboard[]>;
  createDashboard(input: DashboardInput & { url_path: string }): Promise<Dashboard>;
  updateDashboard(id: string, input: Partial<DashboardInput>): Promise<Dashboard>;
  deleteDashboard(id: string): Promise<void>;
  /** null = el panel lo genera Home Assistant automáticamente (no tiene config guardada). */
  getDashboardConfig(urlPath: string | null): Promise<LovelaceConfig | null>;
  saveDashboardConfig(urlPath: string | null, config: LovelaceConfig): Promise<void>;
  /** Solo el modo demo: notificaciones que generan las automatizaciones. */
  subscribeNotifications?(cb: (n: { title?: string; message: string }) => void): () => void;
  close(): void;
}

export function canDelete(entry: EntityRegistryEntry | undefined): boolean {
  if (!entry) return false;
  if (entry.platform === 'automation' && entry.unique_id) return true;
  if (isEditableScene(entry)) return true;
  if (entry.platform === 'consus_ac' && entry.unique_id) return true; // aire por infrarrojo (ver irClimate.ts)
  if ((HELPER_DOMAINS as readonly string[]).includes(entry.platform) && entry.unique_id) return true;
  return (FLOW_HANDLERS as readonly string[]).includes(entry.platform) && !!entry.config_entry_id;
}
