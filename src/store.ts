import { create } from 'zustand';
import { createDemoClient } from './ha/demoClient';
import { withIrClimates } from './ha/irClimate';
import { connectToHomeAssistant, errorMessage } from './ha/realClient';
import type { Area, Device, EntityRegistryEntry, HaClient, HassEntities } from './ha/types';

const LS = {
  creds: 'consus-ha:creds',
  favorites: 'consus-ha:favorites',
  theme: 'consus-ha:theme',
};

export type Theme = 'dark' | 'light' | 'system';
export type Status = 'idle' | 'connecting' | 'ready' | 'error';
export type SheetTab = 'control' | 'settings' | 'info';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

interface SavedCreds {
  demo?: boolean;
  url?: string;
  token?: string;
}

interface HaState {
  status: Status;
  error: string | null;
  client: HaClient | null;
  entities: HassEntities;
  areas: Area[];
  registry: Record<string, EntityRegistryEntry>;
  devices: Record<string, Device>;
  favorites: string[];
  theme: Theme;
  toasts: Toast[];
  sheet: { entityId: string; tab: SheetTab } | null;

  connect(url: string, token: string, remember: boolean): Promise<void>;
  connectDemo(): void;
  restoreSession(): void;
  disconnect(): void;
  toggleFavorite(entityId: string): void;
  setTheme(theme: Theme): void;
  toast(message: string, kind?: Toast['kind']): void;
  dismissToast(id: number): void;
  openEntity(entityId: string, tab?: SheetTab): void;
  closeEntity(): void;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

let unsubscribers: Array<() => void> = [];
let toastSeq = 0;

export const useHa = create<HaState>((set, get) => {
  const attach = (rawClient: HaClient) => {
    const client = withIrClimates(rawClient);
    unsubscribers.forEach((u) => u());
    const prev = get().client;
    if (prev) prev.close();
    set({ client, entities: {}, areas: [], registry: {}, devices: {} });
    unsubscribers = [
      client.subscribeEntities((entities) => set({ entities, status: 'ready', error: null })),
      client.subscribeRegistries((r) =>
        set({
          areas: [...r.areas].sort((a, b) => a.name.localeCompare(b.name, 'es')),
          registry: Object.fromEntries(r.entities.map((e) => [e.entity_id, e])),
          devices: Object.fromEntries(r.devices.map((d) => [d.id, d])),
        }),
      ),
    ];
    if (client.subscribeNotifications) {
      unsubscribers.push(client.subscribeNotifications((n) => get().toast(`🔔 ${n.title ? `${n.title}: ` : ''}${n.message}`, 'info')));
    }
  };

  return {
    status: 'idle',
    error: null,
    client: null,
    entities: {},
    areas: [],
    registry: {},
    devices: {},
    favorites: readJson<string[]>(LS.favorites, []),
    theme: (localStorage.getItem(LS.theme) as Theme | null) ?? 'dark',
    toasts: [],
    sheet: null,

    async connect(url, token, remember) {
      set({ status: 'connecting', error: null });
      try {
        const client = await connectToHomeAssistant(url, token);
        if (remember) localStorage.setItem(LS.creds, JSON.stringify({ url, token } satisfies SavedCreds));
        else localStorage.removeItem(LS.creds);
        attach(client);
      } catch (e) {
        set({ status: 'error', error: errorMessage(e) });
      }
    },

    connectDemo() {
      set({ status: 'connecting', error: null });
      localStorage.setItem(LS.creds, JSON.stringify({ demo: true } satisfies SavedCreds));
      attach(createDemoClient());
    },

    restoreSession() {
      if (get().status !== 'idle' || get().client) return;
      const creds = readJson<SavedCreds | null>(LS.creds, null);
      if (!creds) return;
      if (creds.demo) get().connectDemo();
      else if (creds.url && creds.token) void get().connect(creds.url, creds.token, true);
    },

    disconnect() {
      unsubscribers.forEach((u) => u());
      unsubscribers = [];
      get().client?.close();
      localStorage.removeItem(LS.creds);
      set({ client: null, status: 'idle', entities: {}, areas: [], registry: {}, devices: {}, sheet: null });
    },

    toggleFavorite(entityId) {
      const favs = get().favorites;
      const next = favs.includes(entityId) ? favs.filter((f) => f !== entityId) : [...favs, entityId];
      localStorage.setItem(LS.favorites, JSON.stringify(next));
      set({ favorites: next });
    },

    setTheme(theme) {
      localStorage.setItem(LS.theme, theme);
      set({ theme });
    },

    toast(message, kind = 'info') {
      const id = ++toastSeq;
      set({ toasts: [...get().toasts, { id, message, kind }] });
      setTimeout(() => get().dismissToast(id), kind === 'error' ? 7000 : 3500);
    },

    dismissToast(id) {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    },

    openEntity(entityId, tab = 'control') {
      set({ sheet: { entityId, tab } });
    },

    closeEntity() {
      set({ sheet: null });
    },
  };
});

/** Área de una entidad: la propia o, si no tiene, la de su dispositivo. */
export function areaIdOf(
  entityId: string,
  registry: Record<string, EntityRegistryEntry>,
  devices: Record<string, Device>,
): string | null {
  const reg = registry[entityId];
  if (!reg) return null;
  if (reg.area_id) return reg.area_id;
  return reg.device_id ? (devices[reg.device_id]?.area_id ?? null) : null;
}

/** Llama a un servicio mostrando un toast si falla. */
export async function runService(
  domain: string,
  service: string,
  entityId: string | string[] | null,
  data?: Record<string, unknown>,
): Promise<boolean> {
  const { client, toast } = useHa.getState();
  if (!client) return false;
  try {
    await client.callService(domain, service, data, entityId == null ? undefined : { entity_id: entityId });
    return true;
  } catch (e) {
    toast(errorMessage(e), 'error');
    return false;
  }
}
