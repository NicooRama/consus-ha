import { create } from 'zustand';
import { useHa } from '../store';
import { spotify, SpotifyApiError, type PlayOptions, type SpDevice, type SpPlayer, type SpUser } from './api';
import * as auth from './auth';

type Status = 'unconfigured' | 'loggedOut' | 'connecting' | 'ready';

interface SpotifyState {
  status: Status;
  clientId: string;
  user: SpUser | null;
  player: SpPlayer | null;
  devices: SpDevice[];
  /** acción de reproducción en curso (para deshabilitar botones) */
  busy: boolean;

  init(): Promise<void>;
  setClientId(id: string): void;
  login(): Promise<void>;
  logout(): void;
  refreshPlayer(): Promise<void>;
  refreshDevices(): Promise<SpDevice[]>;
  play(opts?: PlayOptions): Promise<void>;
  pause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  transfer(deviceId: string): Promise<void>;
}

const toast = (msg: string, kind: 'info' | 'success' | 'error' = 'info') => useHa.getState().toast(msg, kind);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const initialStatus = (): Status => (!auth.getClientId() ? 'unconfigured' : auth.hasSession() ? 'connecting' : 'loggedOut');

export const useSpotify = create<SpotifyState>((set, get) => {
  /** Corre una acción de reproducción, avisa si falla y refresca el estado del reproductor. */
  const act = async (fn: () => Promise<unknown>, optimistic?: Partial<SpPlayer>) => {
    set({ busy: true });
    const prev = get().player;
    if (prev && optimistic) set({ player: { ...prev, ...optimistic } });
    try {
      await fn();
    } catch (e) {
      if (prev) set({ player: prev });
      if (e instanceof auth.SessionExpiredError) set({ status: 'loggedOut', user: null });
      toast(errText(e), 'error');
    } finally {
      set({ busy: false });
      // Spotify tarda un instante en reflejar el cambio.
      setTimeout(() => void get().refreshPlayer(), 700);
    }
  };

  return {
    status: initialStatus(),
    clientId: auth.getClientId(),
    user: null,
    player: null,
    devices: [],
    busy: false,

    async init() {
      const redirect = await auth.handleRedirect();
      if (redirect && !redirect.ok) toast(redirect.error, 'error');
      if (!auth.getClientId()) return set({ status: 'unconfigured' });
      if (!auth.hasSession()) return set({ status: 'loggedOut' });
      set({ status: 'connecting' });
      try {
        const user = await spotify.me();
        set({ user, status: 'ready' });
        if (redirect?.ok) toast(`Conectado a Spotify como ${user.display_name ?? user.id}`, 'success');
        void get().refreshPlayer();
        void get().refreshDevices();
      } catch (e) {
        toast(errText(e), 'error');
        if (e instanceof auth.SessionExpiredError || (e instanceof SpotifyApiError && e.status === 403)) auth.logout();
        set({ status: 'loggedOut' });
      }
    },

    setClientId(id) {
      auth.setClientId(id.trim());
      auth.logout();
      set({ clientId: auth.getClientId(), status: auth.getClientId() ? 'loggedOut' : 'unconfigured', user: null, player: null });
    },

    async login() {
      try {
        await auth.startLogin();
      } catch (e) {
        toast(errText(e), 'error');
      }
    },

    logout() {
      auth.logout();
      set({ status: 'loggedOut', user: null, player: null, devices: [] });
    },

    async refreshPlayer() {
      if (get().status !== 'ready') return;
      try {
        set({ player: await spotify.player() });
      } catch (e) {
        if (e instanceof auth.SessionExpiredError) set({ status: 'loggedOut', user: null });
      }
    },

    async refreshDevices() {
      try {
        const devices = await spotify.devices();
        set({ devices });
        return devices;
      } catch {
        return get().devices;
      }
    },

    play(opts) {
      return act(async () => {
        const current = get().player?.device;
        try {
          await spotify.play(opts, current?.is_active ? (current.id ?? undefined) : undefined);
        } catch (e) {
          // Sin dispositivo activo: usamos el primero disponible.
          if (!(e instanceof SpotifyApiError) || (e.status !== 404 && e.reason !== 'NO_ACTIVE_DEVICE')) throw e;
          const devices = await get().refreshDevices();
          const target = devices.find((d) => d.id && !d.is_restricted);
          if (!target?.id) throw e;
          await spotify.play(opts, target.id);
        }
      }, opts ? undefined : { is_playing: true });
    },

    pause() {
      return act(() => spotify.pause(), { is_playing: false });
    },

    next() {
      return act(() => spotify.next());
    },

    previous() {
      return act(() => spotify.previous());
    },

    transfer(deviceId) {
      return act(async () => {
        await spotify.transfer(deviceId, get().player?.is_playing ?? false);
        await get().refreshDevices();
      });
    },
  };
});
