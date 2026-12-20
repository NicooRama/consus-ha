import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, cx, EmptyState, FieldLabel, IconButton, Sheet, Spinner } from '../components/ui';
import { formatDuration, timeAgo } from '../lib/format';
import { navigate } from '../lib/router';
import { useHa } from '../store';
import {
  entryTrack,
  idFromUri,
  pickImage,
  playlistTotal,
  spotify,
  trackArtists,
  trackImage,
  type SpDevice,
  type SpPlaylist,
  type SpPlaylistEntry,
  type SpRecentItem,
  type SpTrack,
} from '../spotify/api';
import { redirectProblem, redirectUri } from '../spotify/auth';
import { useSpotify } from '../spotify/store';

const SPOTIFY_GREEN = '#1DB954';

export function SpotifyPage({ playlistId }: { playlistId?: string }) {
  const status = useSpotify((s) => s.status);

  if (status === 'unconfigured' || status === 'loggedOut') return <Setup />;
  if (status === 'connecting')
    return (
      <div className="grid place-items-center py-24 text-muted">
        <Spinner size={28} />
      </div>
    );
  return <Connected playlistId={playlistId} />;
}

// ---------- Datos ----------
function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: e instanceof Error ? e.message : String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
  }, [...deps, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}

/** Consulta el reproductor cada 5 s mientras la pestaña está visible. */
function usePlayerPolling() {
  const refresh = useSpotify((s) => s.refreshPlayer);
  useEffect(() => {
    void refresh();
    const id = setInterval(() => document.visibilityState === 'visible' && void refresh(), 5000);
    const onVis = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refresh]);
}

// ---------- Configuración / login ----------
function Setup() {
  const status = useSpotify((s) => s.status);
  const clientId = useSpotify((s) => s.clientId);
  const setClientId = useSpotify((s) => s.setClientId);
  const login = useSpotify((s) => s.login);
  const toast = useHa((s) => s.toast);
  const [draft, setDraft] = useState(clientId);
  const problem = redirectProblem();
  const uri = redirectUri();
  const altUrl = location.href.replace('//localhost', '//127.0.0.1');

  return (
    <div className="max-w-2xl space-y-6">
      <Header />

      {problem && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm">
          <Icon name="mdi:alert-outline" size={20} className="mt-px shrink-0 text-amber-400" />
          <div>
            {problem === 'localhost' ? (
              <>
                Spotify no acepta <span className="font-mono">localhost</span> como dirección de retorno. Abrí la app en{' '}
                <a className="font-mono text-accent underline" href={altUrl}>
                  127.0.0.1
                </a>{' '}
                (vas a tener que volver a entrar a Home Assistant ahí).
              </>
            ) : (
              <>Spotify solo permite volver a una dirección HTTPS o de loopback (127.0.0.1). Serví la app por HTTPS para conectar Spotify.</>
            )}
          </div>
        </div>
      )}

      <section className="space-y-4 rounded-3xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon name="mdi:key-outline" size={20} className="text-muted" /> 1. Creá una app en Spotify
        </h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
          <li>
            Entrá a{' '}
            <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer" className="text-accent underline">
              developer.spotify.com/dashboard
            </a>{' '}
            y creá una app con <b className="text-fg">Web API</b>.
          </li>
          <li>
            En <b className="text-fg">Redirect URIs</b> agregá exactamente esta dirección:
            <CopyField value={uri} onCopied={() => toast('Copiado', 'success')} />
          </li>
          <li>Copiá el <b className="text-fg">Client ID</b> (no hace falta el secret) y pegalo acá abajo.</li>
          <li>Si la app está en el plan Personal, en <b className="text-fg">User Management</b> agregá el mail de tu cuenta de Spotify.</li>
        </ol>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setClientId(draft);
          }}
        >
          <input className="field font-mono" placeholder="Client ID" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />
          <Button type="submit" disabled={draft.trim() === clientId}>
            Guardar
          </Button>
        </form>
      </section>

      <section className="space-y-4 rounded-3xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon name="mdi:spotify" size={20} className="text-muted" /> 2. Conectá tu cuenta
        </h2>
        <p className="text-sm text-muted">
          Se pide permiso para leer tus playlists y lo que escuchaste, y para controlar la reproducción. Pausar, reanudar y reproducir requieren Spotify Premium.
        </p>
        <Button
          variant="primary"
          icon="mdi:spotify"
          disabled={status === 'unconfigured' || !!problem}
          onClick={() => void login()}
          style={{ background: SPOTIFY_GREEN, color: '#000' }}
        >
          Conectar con Spotify
        </Button>
      </section>
    </div>
  );
}

function CopyField({ value, onCopied }: { value: string; onCopied: () => void }) {
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-xl bg-surface-2 py-1 pl-3 pr-1">
      <span className="flex-1 truncate font-mono text-xs text-fg">{value}</span>
      <IconButton icon="mdi:content-copy" label="Copiar" className="h-8 w-8" onClick={() => void navigator.clipboard.writeText(value).then(onCopied)} />
    </span>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
          <Icon name="mdi:spotify" size={34} className="text-[#1DB954]" /> Spotify
        </h1>
        <p className="text-muted">Tus playlists, lo último que escuchaste y el control de lo que suena.</p>
      </div>
      {children}
    </header>
  );
}

// ---------- Conectado ----------
function Connected({ playlistId }: { playlistId?: string }) {
  const user = useSpotify((s) => s.user);
  const logout = useSpotify((s) => s.logout);
  usePlayerPolling();

  return (
    <div className="space-y-8">
      {!playlistId && (
        <Header>
          <div className="flex items-center gap-2">
            {user && (
              <span className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pl-1 pr-3 text-sm">
                {pickImage(user.images) ? (
                  <img src={pickImage(user.images)} alt="" className="h-7 w-7 rounded-full object-cover" />
                ) : (
                  <Icon name="mdi:account-circle" size={28} className="text-muted" />
                )}
                {user.display_name ?? user.id}
              </span>
            )}
            <IconButton icon="mdi:logout" label="Desconectar Spotify" onClick={logout} />
          </div>
        </Header>
      )}

      <NowPlaying />

      {playlistId ? (
        <PlaylistView key={playlistId} id={playlistId} />
      ) : (
        <>
          <Recent />
          <MyPlaylists />
        </>
      )}
    </div>
  );
}

// ---------- Reproductor ----------
function useProgress(): number {
  const player = useSpotify((s) => s.player);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!player?.is_playing) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [player?.is_playing]);
  if (!player?.item) return 0;
  const base = player.progress_ms ?? 0;
  const elapsed = player.is_playing ? Math.max(0, now - player.fetched_at) : 0;
  return Math.min(player.item.duration_ms, base + elapsed);
}

function NowPlaying() {
  const player = useSpotify((s) => s.player);
  const busy = useSpotify((s) => s.busy);
  const { play, pause, next, previous } = useSpotify.getState();
  const progress = useProgress();
  const track = player?.item;
  const [queueOpen, setQueueOpen] = useState(false);

  return (
    <section className="sticky top-15 z-20 rounded-3xl border border-line bg-surface/95 p-4 shadow-lg backdrop-blur md:top-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Cover src={trackImage(track, 64)} size={56} />
          <div className="min-w-0">
            {track ? (
              <>
                <p className="truncate font-semibold">{track.name}</p>
                <p className="truncate text-sm text-muted">{trackArtists(track)}</p>
              </>
            ) : (
              <>
                <p className="font-semibold">No hay nada sonando</p>
                <p className="text-sm text-muted">Elegí una playlist o abrí Spotify en algún dispositivo.</p>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <IconButton icon="mdi:skip-previous" label="Anterior" disabled={!track || busy} onClick={() => void previous()} />
          <button
            aria-label={player?.is_playing ? 'Pausar' : 'Reproducir'}
            disabled={busy}
            onClick={() => void (player?.is_playing ? pause() : play())}
            className="grid h-12 w-12 place-items-center rounded-full text-black transition hover:scale-105 active:scale-95 disabled:opacity-50"
            style={{ background: SPOTIFY_GREEN }}
          >
            <Icon name={player?.is_playing ? 'mdi:pause' : 'mdi:play'} size={28} />
          </button>
          <IconButton icon="mdi:skip-next" label="Siguiente" disabled={!track || busy} onClick={() => void next()} />
        </div>

        <div className="flex items-center gap-1">
          <IconButton icon="mdi:playlist-play" label="Ver la cola" onClick={() => setQueueOpen(true)} />
          <DevicePicker />
        </div>
      </div>

      {track && (
        <div className="mt-3 flex items-center gap-3 text-xs tabular-nums text-faint">
          <span>{formatDuration(progress / 1000)}</span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(progress / track.duration_ms) * 100}%`, background: SPOTIFY_GREEN }} />
          </div>
          <span>{formatDuration(track.duration_ms / 1000)}</span>
        </div>
      )}
      <QueueSheet open={queueOpen} onClose={() => setQueueOpen(false)} />
    </section>
  );
}

// ---------- Cola ----------
function QueueSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const currentId = useSpotify((s) => s.player?.item?.id);
  const [data, setData] = useState<{ current: SpTrack | null; queue: SpTrack[] }>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  // Se recarga al abrir y cada vez que cambia la canción mientras está abierta.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    spotify.queue().then(
      (d) => alive && (setData(d), setError(undefined)),
      (e) => alive && setError(e instanceof Error ? e.message : String(e)),
    ).finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, currentId]);

  return (
    <Sheet open={open} onClose={onClose} label="Cola de reproducción">
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Icon name="mdi:playlist-play" size={22} className="text-muted" /> Cola
          {loading && <Spinner size={16} />}
        </h2>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </div>
      <div className="overflow-y-auto px-3 pb-5">
        {error ? (
          <p className="px-2 text-sm text-danger">{error}</p>
        ) : !data ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : !data.current && !data.queue.length ? (
          <p className="px-2 py-6 text-center text-sm text-muted">No hay nada en la cola. Empezá a reproducir algo.</p>
        ) : (
          <>
            {data.current && (
              <>
                <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-faint">Sonando</p>
                <QueueRow track={data.current} current />
              </>
            )}
            {data.queue.length > 0 && (
              <>
                <p className="px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-faint">A continuación</p>
                <ul>
                  {data.queue.map((t, i) => (
                    <li key={`${t.uri}-${i}`}><QueueRow track={t} index={i + 1} /></li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

function QueueRow({ track, index, current }: { track: SpTrack; index?: number; current?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl px-2 py-1.5">
      <span className="w-6 text-right text-sm tabular-nums text-faint">{current ? <Icon name="mdi:volume-high" size={16} className="text-[#1DB954]" /> : index}</span>
      <Cover src={trackImage(track, 40)} size={40} rounded="rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-sm font-medium', current && 'text-[#1DB954]')}>{track.name}</span>
        <span className="block truncate text-xs text-muted">{trackArtists(track)}</span>
      </span>
      <span className="text-xs tabular-nums text-faint">{formatDuration(track.duration_ms / 1000)}</span>
    </div>
  );
}

const DEVICE_ICONS: Record<string, string> = {
  computer: 'mdi:laptop',
  smartphone: 'mdi:cellphone',
  speaker: 'mdi:speaker',
  tv: 'mdi:television',
  castvideo: 'mdi:television',
  castaudio: 'mdi:speaker',
  avr: 'mdi:speaker',
};

function DevicePicker() {
  const devices = useSpotify((s) => s.devices);
  const player = useSpotify((s) => s.player);
  const { refreshDevices, transfer } = useSpotify.getState();
  const active: SpDevice | undefined = player?.device ?? devices.find((d) => d.is_active);
  const options = useMemo(() => {
    const list = [...devices];
    if (active?.id && !list.some((d) => d.id === active.id)) list.unshift(active);
    return list.filter((d) => d.id);
  }, [devices, active]);

  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      <Icon name={DEVICE_ICONS[active?.type.toLowerCase() ?? ''] ?? 'mdi:speaker'} size={20} />
      <select
        className="field h-10 max-w-48 py-0"
        value={active?.id ?? ''}
        onFocus={() => void refreshDevices()}
        onPointerDown={() => void refreshDevices()}
        onChange={(e) => e.target.value && void transfer(e.target.value)}
        aria-label="Dispositivo"
      >
        {!active && <option value="">Sin dispositivo</option>}
        {options.map((d) => (
          <option key={d.id} value={d.id!} disabled={d.is_restricted}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Cover({ src, size, rounded = 'rounded-xl' }: { src?: string; size: number; rounded?: string }) {
  return src ? (
    <img src={src} alt="" width={size} height={size} className={cx('shrink-0 object-cover', rounded)} style={{ width: size, height: size }} />
  ) : (
    <span className={cx('grid shrink-0 place-items-center bg-surface-3 text-faint', rounded)} style={{ width: size, height: size }}>
      <Icon name="mdi:music-note" size={size * 0.45} />
    </span>
  );
}

// ---------- Recientes ----------
function Recent() {
  const { data, error, loading } = useAsync(() => spotify.recentlyPlayed(), []);
  const mine = useMyPlaylistsCache();
  const play = useSpotify((s) => s.play);
  const items = data?.items ?? [];

  // Playlists desde las que se escuchó algo, en orden de más reciente.
  const recentPlaylistIds = useMemo(() => {
    const seen = new Set<string>();
    items.forEach((i) => i.context?.type === 'playlist' && seen.add(idFromUri(i.context.uri)));
    return [...seen].slice(0, 12);
  }, [items]);

  const recentPlaylists = useAsync(
    () =>
      Promise.all(
        recentPlaylistIds.map(async (id) => mine.find((p) => p.id === id) ?? (await spotify.playlist(id).catch(() => null))),
      ).then((l) => l.filter((p): p is SpPlaylist => !!p)),
    [recentPlaylistIds.join(','), mine.length],
  );

  const tracks = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((i) => i.track && !seen.has(i.track.id) && seen.add(i.track.id)).slice(0, 20);
  }, [items]);

  if (loading && !data) return <SectionSkeleton title="Escuchado recientemente" />;
  if (error) return <ErrorBox title="Escuchado recientemente" error={error} />;

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle icon="mdi:history">Playlists recientes</SectionTitle>
        {recentPlaylists.loading && !recentPlaylists.data ? (
          <Spinner />
        ) : recentPlaylists.data?.length ? (
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {recentPlaylists.data.map((p) => (
              <PlaylistCard key={p.id} p={p} className="w-40 shrink-0" />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Todavía no escuchaste playlists últimamente.</p>
        )}
      </section>

      <section>
        <SectionTitle icon="mdi:music-note">Canciones recientes</SectionTitle>
        {tracks.length ? (
          <ul className="grid gap-1 lg:grid-cols-2">
            {tracks.map((i) => (
              <RecentRow key={i.track.id + i.played_at} item={i} onPlay={() => void play(playOptionsFor(i))} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No hay reproducciones recientes.</p>
        )}
      </section>
    </div>
  );
}

/** Reproduce la canción dentro de su playlist/álbum si se puede, así sigue con las demás. */
function playOptionsFor(i: SpRecentItem) {
  if (i.context && (i.context.type === 'playlist' || i.context.type === 'album')) return { context_uri: i.context.uri, offset: { uri: i.track.uri } };
  return { uris: [i.track.uri] };
}

function RecentRow({ item, onPlay }: { item: SpRecentItem; onPlay: () => void }) {
  return (
    <li>
      <TrackButton track={item.track} onPlay={onPlay} right={<span className="text-xs text-faint">{timeAgo(item.played_at)}</span>} />
    </li>
  );
}

function TrackButton({ track, onPlay, right, index }: { track: SpTrack; onPlay: () => void; right?: React.ReactNode; index?: number }) {
  const currentId = useSpotify((s) => s.player?.item?.id);
  const isCurrent = currentId === track.id;
  return (
    <button onClick={onPlay} className="group flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left transition hover:bg-surface-2">
      {index !== undefined && <span className="w-6 text-right text-sm tabular-nums text-faint">{index}</span>}
      <span className="relative">
        <Cover src={trackImage(track, 40)} size={40} rounded="rounded-lg" />
        <span className="absolute inset-0 hidden place-items-center rounded-lg bg-black/50 text-white group-hover:grid">
          <Icon name="mdi:play" size={22} />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-sm font-medium', isCurrent && 'text-[#1DB954]')}>{track.name}</span>
        <span className="block truncate text-xs text-muted">{trackArtists(track)}</span>
      </span>
      {right}
    </button>
  );
}

// ---------- Mis playlists ----------
let playlistsCache: SpPlaylist[] = [];
const cacheListeners = new Set<() => void>();
function setPlaylistsCache(l: SpPlaylist[]) {
  playlistsCache = l;
  cacheListeners.forEach((f) => f());
}
function useMyPlaylistsCache() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    cacheListeners.add(f);
    return () => void cacheListeners.delete(f);
  }, []);
  return playlistsCache;
}

function MyPlaylists() {
  const [list, setList] = useState<SpPlaylist[]>(playlistsCache);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(async (url?: string) => {
    setLoading(true);
    try {
      const page = await spotify.myPlaylists(url);
      setList((prev) => {
        const merged = url ? [...prev, ...page.items] : page.items;
        setPlaylistsCache(merged);
        return merged;
      });
      setNext(page.next);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void load(), [load]);

  if (error) return <ErrorBox title="Tus playlists" error={error} />;
  return (
    <section>
      <SectionTitle icon="mdi:playlist-music">
        Tus playlists {list.length > 0 && <span className="text-sm font-normal text-faint">{list.length}</span>}
      </SectionTitle>
      {loading && !list.length ? (
        <Spinner />
      ) : list.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {list.map((p) => (
            <PlaylistCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <EmptyState icon="mdi:playlist-music" title="No tenés playlists" />
      )}
      {next && (
        <div className="mt-4 flex justify-center">
          <Button loading={loading} onClick={() => void load(next)}>
            Cargar más
          </Button>
        </div>
      )}
    </section>
  );
}

function PlaylistCard({ p, className }: { p: SpPlaylist; className?: string }) {
  const play = useSpotify((s) => s.play);
  const pause = useSpotify((s) => s.pause);
  const isContext = useSpotify((s) => s.player?.context?.uri === p.uri);
  const playing = useSpotify((s) => !!s.player?.is_playing && s.player.context?.uri === p.uri);
  const img = pickImage(p.images, 300);
  const open = () => navigate(`/spotify/playlist/${p.id}`);
  return (
    <div className={cx('group rounded-3xl border border-line bg-surface p-3 transition hover:-translate-y-0.5 hover:border-[#1DB954]/50', className)}>
      <div className="relative">
        <button onClick={open} className="block w-full" aria-label={`Abrir ${p.name}`}>
          {img ? (
            <img src={img} alt="" loading="lazy" className="aspect-square w-full rounded-2xl object-cover" />
          ) : (
            <span className="grid aspect-square w-full place-items-center rounded-2xl bg-surface-3 text-faint">
              <Icon name="mdi:playlist-music" size={48} />
            </span>
          )}
        </button>
        <button
          aria-label={playing ? `Pausar ${p.name}` : `Reproducir ${p.name}`}
          onClick={() => void (playing ? pause() : play({ context_uri: p.uri }))}
          className={cx(
            'absolute bottom-2 right-2 grid h-11 w-11 place-items-center rounded-full text-black shadow-lg transition',
            playing ? 'opacity-100' : 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:opacity-100 max-md:translate-y-0 max-md:opacity-100',
          )}
          style={{ background: SPOTIFY_GREEN }}
        >
          <Icon name={playing ? 'mdi:pause' : 'mdi:play'} size={24} />
        </button>
      </div>
      <button onClick={open} className="block w-full text-left">
        <span className={cx('mt-2 block truncate text-sm font-semibold', isContext && 'text-[#1DB954]')}>{p.name}</span>
        <span className="block truncate text-xs text-muted">
          {playlistTotal(p) ? `${playlistTotal(p)} canciones · ` : ''}
          {p.owner.display_name ?? p.owner.id}
        </span>
      </button>
    </div>
  );
}

// ---------- Detalle de playlist ----------
function PlaylistView({ id }: { id: string }) {
  const meta = useAsync(() => spotify.playlist(id), [id]);
  const play = useSpotify((s) => s.play);
  const [entries, setEntries] = useState<SpPlaylistEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(
    async (url?: string) => {
      setLoading(true);
      try {
        const page = await spotify.playlistItems(id, url);
        setEntries((prev) => (url ? [...prev, ...page.items] : page.items));
        setNext(page.next);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [id],
  );
  useEffect(() => void load(), [load]);

  const p = meta.data;
  const tracks = entries.map(entryTrack).filter((t): t is SpTrack => !!t && !!t.uri);

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/spotify')} className="flex items-center gap-1 text-sm text-muted hover:text-fg">
        <Icon name="mdi:arrow-left" size={18} /> Spotify
      </button>

      {meta.error ? (
        <ErrorBox title="Playlist" error={meta.error} />
      ) : (
        <header className="flex flex-wrap items-end gap-5">
          <Cover src={pickImage(p?.images, 300)} size={160} rounded="rounded-3xl" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-faint">Playlist</p>
            <h1 className="truncate text-3xl font-semibold tracking-tight">{p?.name ?? '…'}</h1>
            {p?.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{plainText(p.description)}</p>}
            <p className="mt-1 text-sm text-muted">
              {p?.owner.display_name ?? p?.owner.id}
              {p && playlistTotal(p) ? ` · ${playlistTotal(p)} canciones` : ''}
            </p>
            <div className="mt-4 flex gap-2">
              <Button variant="primary" icon="mdi:play" disabled={!p} onClick={() => p && void play({ context_uri: p.uri })} style={{ background: SPOTIFY_GREEN, color: '#000' }}>
                Reproducir
              </Button>
              {p?.external_urls?.spotify && (
                <a href={p.external_urls.spotify} target="_blank" rel="noreferrer">
                  <Button icon="mdi:open-in-new">Abrir en Spotify</Button>
                </a>
              )}
            </div>
          </div>
        </header>
      )}

      {error ? (
        <ErrorBox title="Canciones" error={error} />
      ) : loading && !entries.length ? (
        <Spinner />
      ) : tracks.length ? (
        <ul className="space-y-0.5">
          {tracks.map((t, i) => (
            <li key={`${t.uri}-${i}`}>
              <TrackButton
                track={t}
                index={i + 1}
                onPlay={() => p && void play({ context_uri: p.uri, offset: { position: i } })}
                right={<span className="text-xs tabular-nums text-faint">{formatDuration(t.duration_ms / 1000)}</span>}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="mdi:music-note" title="Sin canciones">
          Esta playlist está vacía o Spotify no deja leer su contenido.
        </EmptyState>
      )}
      {next && (
        <div className="flex justify-center">
          <Button loading={loading} onClick={() => void load(next)}>
            Cargar más
          </Button>
        </div>
      )}
    </div>
  );
}

/** Las descripciones de Spotify traen HTML (links, entidades); mostramos solo el texto. */
function plainText(html: string) {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

// ---------- Piezas ----------
function SectionTitle({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
      <Icon name={icon} size={20} className="text-muted" />
      {children}
    </h2>
  );
}

function SectionSkeleton({ title }: { title: string }) {
  return (
    <section>
      <SectionTitle icon="mdi:history">{title}</SectionTitle>
      <Spinner />
    </section>
  );
}

function ErrorBox({ title, error }: { title: string; error: string }) {
  return (
    <section>
      <FieldLabel>{title}</FieldLabel>
      <div className="flex items-start gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm">
        <Icon name="mdi:alert-circle" size={20} className="mt-px shrink-0 text-danger" />
        {error}
      </div>
    </section>
  );
}
