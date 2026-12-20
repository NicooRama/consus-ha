import { getAccessToken } from './auth';

const BASE = 'https://api.spotify.com/v1';

// ---------- Tipos (solo lo que usamos) ----------
export interface SpImage {
  url: string;
  width?: number | null;
  height?: number | null;
}

export interface SpUser {
  id: string;
  display_name: string | null;
  images?: SpImage[];
  product?: string;
}

export interface SpArtist {
  id: string;
  name: string;
}

export interface SpTrack {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: SpArtist[];
  album?: { id: string; name: string; uri: string; images: SpImage[] };
  /** episodios de podcast */
  type?: 'track' | 'episode';
  images?: SpImage[];
  show?: { name: string };
}

export interface SpPlaylist {
  id: string;
  uri: string;
  name: string;
  description?: string | null;
  images: SpImage[] | null;
  owner: { id: string; display_name?: string | null };
  /** desde feb-2026 el resumen de canciones se llama `items` (antes `tracks`) */
  items?: { total: number };
  tracks?: { total: number };
  external_urls?: { spotify?: string };
}

export interface SpPlaylistEntry {
  added_at: string | null;
  /** feb-2026: `item`; antes: `track` */
  item?: SpTrack | null;
  track?: SpTrack | null;
}

export interface SpDevice {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  is_restricted: boolean;
  volume_percent: number | null;
}

export interface SpContext {
  type: 'playlist' | 'album' | 'artist' | 'show' | string;
  uri: string;
}

export interface SpPlayer {
  device: SpDevice;
  is_playing: boolean;
  progress_ms: number | null;
  shuffle_state: boolean;
  repeat_state: 'off' | 'track' | 'context';
  context: SpContext | null;
  item: SpTrack | null;
  currently_playing_type: string;
  /** cuándo lo leímos, para interpolar el progreso */
  fetched_at: number;
}

export interface SpRecentItem {
  track: SpTrack;
  played_at: string;
  context: SpContext | null;
}

export interface Paging<T> {
  items: T[];
  next: string | null;
  total?: number;
}

export interface PlayOptions {
  context_uri?: string;
  uris?: string[];
  offset?: { uri: string } | { position: number };
}

// ---------- Errores ----------
export class SpotifyApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string,
  ) {
    super(message);
  }
}

function friendly(status: number, reason: string | undefined, message: string): string {
  if (reason === 'PREMIUM_REQUIRED') return 'Para controlar la reproducción hace falta Spotify Premium.';
  if (reason === 'NO_ACTIVE_DEVICE') return 'No hay ningún dispositivo de Spotify activo. Abrí Spotify en tu celu o compu y probá de nuevo.';
  if (status === 429) return 'Spotify está limitando las consultas. Esperá unos segundos.';
  if (status === 403) return `Spotify no permite esta acción (${message || 'prohibido'}). Si la app está en el plan Personal, revisá que tu usuario esté en la lista de usuarios del dashboard.`;
  return message || `Error ${status} de Spotify`;
}

// ---------- Fetch ----------
async function request<T>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  const url = new URL(path.startsWith('http') ? path : BASE + path);
  Object.entries(init.query ?? {}).forEach(([k, v]) => v !== undefined && url.searchParams.set(k, String(v)));

  const send = async (token: string) =>
    fetch(url, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  let res = await send(await getAccessToken());
  if (res.status === 401) res = await send(await getAccessToken(true));

  if (res.status === 204 || res.status === 202) return null as T;
  // Algunos endpoints de reproducción responden 200 con texto plano (un id) en vez de 204: no es un error.
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    if (res.ok) return null as T;
    throw new SpotifyApiError(friendly(res.status, undefined, text.slice(0, 200)), res.status);
  }
  if (!res.ok) {
    const err = json?.error ?? {};
    throw new SpotifyApiError(friendly(res.status, err.reason, err.message), res.status, err.reason);
  }
  return json as T;
}

// ---------- Endpoints ----------
export const spotify = {
  me: () => request<SpUser>('/me'),

  myPlaylists: (next?: string) => request<Paging<SpPlaylist>>(next ?? '/me/playlists', { query: next ? undefined : { limit: 50 } }),

  playlist: (id: string) => request<SpPlaylist>(`/playlists/${id}`),

  /** feb-2026: /playlists/{id}/tracks → /playlists/{id}/items */
  playlistItems: (id: string, next?: string) => request<Paging<SpPlaylistEntry>>(next ?? `/playlists/${id}/items`, { query: next ? undefined : { limit: 100 } }),

  recentlyPlayed: () => request<Paging<SpRecentItem>>('/me/player/recently-played', { query: { limit: 50 } }),

  /** null si no hay reproducción activa (204). */
  player: async () => {
    const p = await request<Omit<SpPlayer, 'fetched_at'> | null>('/me/player', { query: { additional_types: 'episode' } });
    return p ? ({ ...p, fetched_at: Date.now() } as SpPlayer) : null;
  },

  /** Lo que suena y lo que viene (incluye lo agregado a mano y, después, lo que sigue del contexto). */
  queue: () => request<{ currently_playing: SpTrack | null; queue: SpTrack[] } | null>('/me/player/queue').then((r) => ({ current: r?.currently_playing ?? null, queue: r?.queue ?? [] })),

  devices: () => request<{ devices: SpDevice[] }>('/me/player/devices').then((r) => r?.devices ?? []),

  play: (opts: PlayOptions | undefined, deviceId?: string) => request<null>('/me/player/play', { method: 'PUT', query: { device_id: deviceId }, body: opts ?? {} }),
  pause: (deviceId?: string) => request<null>('/me/player/pause', { method: 'PUT', query: { device_id: deviceId } }),
  next: () => request<null>('/me/player/next', { method: 'POST' }),
  previous: () => request<null>('/me/player/previous', { method: 'POST' }),
  transfer: (deviceId: string, play: boolean) => request<null>('/me/player', { method: 'PUT', body: { device_ids: [deviceId], play } }),
};

// ---------- Helpers ----------
export const entryTrack = (e: SpPlaylistEntry) => e.item ?? e.track ?? null;
export const playlistTotal = (p: SpPlaylist) => p.items?.total ?? p.tracks?.total ?? 0;
export const idFromUri = (uri: string) => uri.split(':').pop() ?? '';

/** La imagen más chica que sea al menos `min` px (Spotify las ordena de mayor a menor). */
export function pickImage(images: SpImage[] | null | undefined, min = 64): string | undefined {
  if (!images?.length) return undefined;
  const fit = [...images].reverse().find((i) => (i.width ?? 640) >= min);
  return (fit ?? images[0]).url;
}

export function trackImage(t: SpTrack | null | undefined, min = 64) {
  return pickImage(t?.album?.images ?? t?.images, min);
}

export function trackArtists(t: SpTrack | null | undefined) {
  if (!t) return '';
  return t.artists?.length ? t.artists.map((a) => a.name).join(', ') : (t.show?.name ?? '');
}
