import type { AutomationConfig } from './automation';
import { slugify } from '../lib/format';
import type { Dashboard, DashboardInput, LovelaceConfig } from './lovelace';
import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  getServices,
  subscribeEntities,
  type Connection,
  type HassEntities,
} from 'home-assistant-js-websocket';
import {
  FLOW_HANDLERS,
  HELPER_DOMAINS,
  type Area,
  type Device,
  type EntityChanges,
  type EntityRegistryEntry,
  type FlowHandler,
  type HaClient,
  type HelperDomain,
  type HistoryPoint,
  isEditableScene,
  isEditableScript,
  type SceneConfig,
  type ScriptConfig,
  type Registries,
  type TemplateResult,
} from './types';

export function normalizeUrl(raw: string): string {
  let url = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url;
}

export function errorMessage(err: unknown): string {
  if (!err) return 'Error desconocido';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return String(err);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function connectToHomeAssistant(rawUrl: string, token: string): Promise<HaClient> {
  const url = normalizeUrl(rawUrl);
  if (location.protocol === 'https:' && url.startsWith('http:')) {
    throw new Error(
      import.meta.env.PROD
        ? `Esta página se sirve por HTTPS y Home Assistant por HTTP: el navegador bloquea esa conexión. Poné la dirección de esta misma página (${location.origin}): la app ya le pasa las llamadas a Home Assistant.`
        : 'Esta página se sirve por HTTPS y Home Assistant por HTTP: el navegador bloquea esa conexión. Usá la URL HTTPS de Home Assistant.',
    );
  }
  const auth = createLongLivedTokenAuth(url, token.trim());
  try {
    const conn = await createConnection({ auth });
    return new RealClient(conn, url, token.trim());
  } catch (err) {
    if (err === ERR_INVALID_AUTH) throw new Error('El token no es válido o expiró. Generá uno nuevo desde tu perfil de Home Assistant.');
    if (err === ERR_CANNOT_CONNECT) throw new Error(`No se pudo conectar a ${url}. Revisá la URL y que Home Assistant sea accesible desde este equipo.`);
    throw new Error(`Error al conectar: ${errorMessage(err)}`);
  }
}

class RealClient implements HaClient {
  readonly mode = 'real' as const;

  constructor(
    private conn: Connection,
    readonly url: string,
    private token: string,
  ) {}

  private ws<T>(msg: Record<string, unknown>): Promise<T> {
    return this.conn.sendMessagePromise<T>(msg as never).catch((e) => {
      throw new Error(errorMessage(e));
    });
  }

  private async rest<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.url + path, {
        method,
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error(
        'El navegador bloqueó la llamada a la API REST (CORS). Agregá el origen de esta app en "http: cors_allowed_origins" de configuration.yaml, o usá el proxy del dev server (HA_URL).',
      );
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(json?.message ?? `Error HTTP ${res.status}`);
    return json as T;
  }

  subscribeEntities(cb: (entities: HassEntities) => void) {
    return subscribeEntities(this.conn, cb);
  }

  subscribeRegistries(cb: (r: Registries) => void) {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [areas, entities, devices] = await Promise.all([
          this.ws<Area[]>({ type: 'config/area_registry/list' }),
          this.ws<EntityRegistryEntry[]>({ type: 'config/entity_registry/list' }),
          this.ws<Device[]>({ type: 'config/device_registry/list' }),
        ]);
        if (!cancelled) cb({ areas, entities, devices });
      } catch (e) {
        console.warn('No se pudieron cargar los registros', e);
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };
    void load();
    const subs = ['area_registry_updated', 'entity_registry_updated', 'device_registry_updated'].map((ev) =>
      this.conn.subscribeEvents(schedule, ev),
    );
    this.conn.addEventListener('ready', schedule);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      this.conn.removeEventListener('ready', schedule);
      subs.forEach((p) => p.then((u) => u()).catch(() => {}));
    };
  }

  async callService(domain: string, service: string, data?: Record<string, unknown>, target?: { entity_id: string | string[] }) {
    try {
      await callService(this.conn, domain, service, data, target);
    } catch (e) {
      throw new Error(errorMessage(e));
    }
  }

  renderTemplate(template: string, cb: (r: TemplateResult) => void) {
    let unsub: (() => Promise<void>) | null = null;
    let closed = false;
    this.conn
      .subscribeMessage<{ result?: unknown; error?: string }>(
        (msg) => {
          if (msg.error) cb({ error: msg.error });
          else cb({ result: typeof msg.result === 'string' ? msg.result : JSON.stringify(msg.result) });
        },
        { type: 'render_template', template, report_errors: true, strict: false },
      )
      .then((u) => {
        if (closed) void u();
        else unsub = u;
      })
      .catch((e) => cb({ error: errorMessage(e) }));
    return () => {
      closed = true;
      void unsub?.().catch(() => {});
    };
  }

  async getHistory(entityId: string, hours: number): Promise<HistoryPoint[]> {
    const start = new Date(Date.now() - hours * 3600_000).toISOString();
    const res = await this.ws<Record<string, Array<{ s: string; lu: number }>>>({
      type: 'history/history_during_period',
      start_time: start,
      entity_ids: [entityId],
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
    return (res[entityId] ?? [])
      .map((p) => ({ t: p.lu * 1000, v: Number(p.s) }))
      .filter((p) => Number.isFinite(p.v));
  }

  private async findEntity(match: (e: EntityRegistryEntry) => boolean): Promise<string | null> {
    for (let i = 0; i < 12; i++) {
      const entries = await this.ws<EntityRegistryEntry[]>({ type: 'config/entity_registry/list' });
      const found = entries.find(match);
      if (found) return found.entity_id;
      await sleep(300);
    }
    return null;
  }

  async createHelper(domain: HelperDomain, config: Record<string, unknown>) {
    const item = await this.ws<{ id: string }>({ type: `${domain}/create`, ...config });
    const id = await this.findEntity((e) => e.platform === domain && e.unique_id === item.id);
    return id ?? `${domain}.${item.id}`;
  }

  async createFlowEntry(handler: FlowHandler, step: string, data: Record<string, unknown>) {
    type FlowResult = {
      flow_id: string;
      type: 'menu' | 'form' | 'create_entry' | 'abort';
      step_id?: string;
      errors?: Record<string, string> | null;
      reason?: string;
      result?: { entry_id: string } | string;
    };
    let r = await this.rest<FlowResult>('POST', '/api/config/config_entries/flow', { handler, show_advanced_options: false });
    if (r.type === 'menu') r = await this.rest<FlowResult>('POST', `/api/config/config_entries/flow/${r.flow_id}`, { next_step_id: step });
    if (r.type !== 'form') throw new Error(`Respuesta inesperada del asistente de ${handler}: ${r.type}`);
    r = await this.rest<FlowResult>('POST', `/api/config/config_entries/flow/${r.flow_id}`, data);
    if (r.type === 'form') {
      const errs = Object.entries(r.errors ?? {}).map(([k, v]) => `${k}: ${v}`).join(', ');
      throw new Error(`Home Assistant rechazó la configuración${errs ? ` (${errs})` : ''}.`);
    }
    if (r.type === 'abort') throw new Error(`Cancelado por Home Assistant: ${r.reason}`);
    const entryId = typeof r.result === 'string' ? r.result : r.result?.entry_id;
    const id = entryId ? await this.findEntity((e) => e.config_entry_id === entryId) : null;
    if (!id) throw new Error('La entidad se creó, pero no se encontró en el registro todavía.');
    return id;
  }

  async updateEntity(entityId: string, changes: EntityChanges) {
    await this.ws({ type: 'config/entity_registry/update', entity_id: entityId, ...changes });
  }

  async getEntityOptions(entityId: string) {
    try {
      const entry = await this.ws<{ options?: Record<string, unknown> }>({ type: 'config/entity_registry/get', entity_id: entityId });
      return entry.options ?? {};
    } catch {
      return null;
    }
  }

  async getAutomationConfig(entityId: string) {
    try {
      const res = await this.ws<{ config: AutomationConfig }>({ type: 'automation/config', entity_id: entityId });
      return res.config ?? null;
    } catch {
      return null;
    }
  }

  async saveAutomation(config: AutomationConfig) {
    const id = config.id ?? String(Date.now());
    await this.rest('POST', `/api/config/automation/config/${encodeURIComponent(id)}`, { ...config, id });
    const entityId = await this.findEntity((e) => e.platform === 'automation' && e.unique_id === id);
    if (!entityId) throw new Error('La automatización se guardó, pero Home Assistant todavía no la cargó. Revisá los logs de HA.');
    return entityId;
  }

  async deleteAutomation(configId: string) {
    await this.rest('DELETE', `/api/config/automation/config/${encodeURIComponent(configId)}`);
  }

  async saveScene(config: SceneConfig) {
    const id = config.id ?? String(Date.now());
    await this.rest('POST', `/api/config/scene/config/${encodeURIComponent(id)}`, { ...config, id });
    const entityId = await this.findEntity((e) => e.platform === 'homeassistant' && e.unique_id === id && e.entity_id.startsWith('scene.'));
    if (!entityId) {
      throw new Error('La escena se guardó, pero Home Assistant no la cargó. Revisá que configuration.yaml tenga "scene: !include scenes.yaml".');
    }
    return entityId;
  }

  async getSceneConfig(entry: EntityRegistryEntry) {
    try {
      return await this.rest<SceneConfig>('GET', `/api/config/scene/config/${encodeURIComponent(entry.unique_id!)}`);
    } catch {
      return null;
    }
  }

  async getScriptConfig(entry: EntityRegistryEntry) {
    try {
      return await this.rest<ScriptConfig>('GET', `/api/config/script/config/${encodeURIComponent(entry.unique_id!)}`);
    } catch {
      return null;
    }
  }

  async saveScript(config: ScriptConfig, existingId?: string) {
    let id = existingId;
    if (!id) {
      // El id de un script nuevo es su object_id (script.<id>): tiene que ser un slug y no chocar con uno existente.
      const base = slugify(config.alias) || 'script';
      const taken = await this.statesIds();
      id = base;
      for (let i = 2; taken[`script.${id}`]; i++) id = `${base}_${i}`;
    }
    await this.rest('POST', `/api/config/script/config/${encodeURIComponent(id)}`, config);
    const entityId = await this.findEntity((e) => e.platform === 'script' && e.unique_id === id);
    if (!entityId) {
      throw new Error('El script se guardó, pero Home Assistant no lo cargó. Revisá que configuration.yaml tenga "script: !include scripts.yaml".');
    }
    return entityId;
  }

  private async statesIds(): Promise<Record<string, true>> {
    const entries = await this.ws<EntityRegistryEntry[]>({ type: 'config/entity_registry/list' });
    const states = await this.ws<Array<{ entity_id: string }>>({ type: 'get_states' });
    return Object.fromEntries([...entries.map((e) => e.entity_id), ...states.map((s) => s.entity_id)].map((id) => [id, true as const]));
  }

  async listDashboards() {
    return this.ws<Dashboard[]>({ type: 'lovelace/dashboards/list' });
  }

  async createDashboard(input: DashboardInput & { url_path: string }) {
    return this.ws<Dashboard>({ type: 'lovelace/dashboards/create', mode: 'storage', ...input, ...(input.icon ? {} : { icon: undefined }) });
  }

  async updateDashboard(id: string, input: Partial<DashboardInput>) {
    return this.ws<Dashboard>({ type: 'lovelace/dashboards/update', dashboard_id: id, ...input });
  }

  async deleteDashboard(id: string) {
    await this.ws({ type: 'lovelace/dashboards/delete', dashboard_id: id });
  }

  async getDashboardConfig(urlPath: string | null) {
    try {
      return await this.conn.sendMessagePromise<LovelaceConfig>({ type: 'lovelace/config', url_path: urlPath, force: false } as never);
    } catch (e) {
      if (e && typeof e === 'object' && (e as { code?: string }).code === 'config_not_found') return null;
      throw new Error(errorMessage(e));
    }
  }

  async saveDashboardConfig(urlPath: string | null, config: LovelaceConfig) {
    await this.ws({ type: 'lovelace/config/save', url_path: urlPath, config });
  }

  async listNotifyServices() {
    const services = await getServices(this.conn);
    return Object.keys(services.notify ?? {})
      .filter((s) => s !== 'send_message')
      .map((s) => `notify.${s}`);
  }

  async deleteEntity(entry: EntityRegistryEntry) {
    if (entry.platform === 'automation' && entry.unique_id) return this.deleteAutomation(entry.unique_id);
    if (isEditableScene(entry)) {
      await this.rest('DELETE', `/api/config/scene/config/${encodeURIComponent(entry.unique_id!)}`);
      return;
    }
    if (isEditableScript(entry)) {
      await this.rest('DELETE', `/api/config/script/config/${encodeURIComponent(entry.unique_id!)}`);
      return;
    }
    if ((HELPER_DOMAINS as readonly string[]).includes(entry.platform) && entry.unique_id) {
      await this.ws({ type: `${entry.platform}/delete`, [`${entry.platform}_id`]: entry.unique_id });
    } else if ((FLOW_HANDLERS as readonly string[]).includes(entry.platform) && entry.config_entry_id) {
      await this.rest('DELETE', `/api/config/config_entries/entry/${entry.config_entry_id}`);
    } else {
      throw new Error('Esta entidad la gestiona una integración y no se puede eliminar desde acá.');
    }
  }

  async createArea(name: string, icon?: string | null) {
    return this.ws<Area>({ type: 'config/area_registry/create', name, ...(icon ? { icon } : {}) });
  }

  close() {
    this.conn.close();
  }
}
