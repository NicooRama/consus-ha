import { useEffect } from 'react';
import { EntitySheet } from './components/EntitySheet';
import { Icon, loadIcons } from './components/Icon';
import { cx, Spinner, Toasts } from './components/ui';
import { registerServiceWorker } from './lib/pwa';
import { navigate, useRoute } from './lib/router';
import { AutomationEditorPage } from './pages/AutomationEditor';
import { AutomationsPage } from './pages/Automations';
import { CreatePage } from './pages/Create';
import { DashboardsPage } from './pages/Dashboards';
import { DashboardViewPage } from './pages/DashboardView';
import { EntitiesPage } from './pages/Entities';
import { HomePage } from './pages/Home';
import { LoginPage } from './pages/Login';
import { SettingsPage } from './pages/Settings';
import { SpotifyPage } from './pages/Spotify';
import { useHa } from './store';

void loadIcons();
registerServiceWorker();

const NAV = [
  { path: '/', label: 'Inicio', icon: 'mdi:home-variant-outline', activeIcon: 'mdi:home-variant' },
  { path: '/dashboards', label: 'Paneles', icon: 'mdi:view-dashboard-outline', activeIcon: 'mdi:view-dashboard' },
  { path: '/automations', label: 'Automatizaciones', short: 'Automat.', icon: 'mdi:robot-outline', activeIcon: 'mdi:robot' },
  { path: '/spotify', label: 'Spotify', icon: 'mdi:spotify', activeIcon: 'mdi:spotify' },
  { path: '/entities', label: 'Entidades', icon: 'mdi:format-list-bulleted-square', activeIcon: 'mdi:format-list-bulleted-square' },
  { path: '/create', label: 'Crear', icon: 'mdi:plus-circle-outline', activeIcon: 'mdi:plus-circle' },
  { path: '/settings', label: 'Ajustes', icon: 'mdi:cog-outline', activeIcon: 'mdi:cog' },
] as Array<{ path: string; label: string; short?: string; icon: string; activeIcon: string }>;

/** En el celular la barra inferior muestra 5; Ajustes va arriba a la derecha. */
const MOBILE_NAV = ['/', '/dashboards', '/create', '/automations', '/entities'];

function useThemeAttribute() {
  const theme = useHa((s) => s.theme);
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0c11' : '#f3f4f7');
    };
    apply();
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export function App() {
  useThemeAttribute();
  const status = useHa((s) => s.status);
  const client = useHa((s) => s.client);

  useEffect(() => {
    useHa.getState().restoreSession();
  }, []);

  if (!client || status === 'error' || status === 'idle') {
    return (
      <>
        {status === 'connecting' && !client ? <Splash text="Conectando con Home Assistant…" /> : <LoginPage />}
        <Toasts />
      </>
    );
  }
  if (status === 'connecting') return <Splash text="Cargando tu casa…" />;

  return <Shell />;
}

function Splash({ text }: { text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-4 text-muted">
        <Spinner size={32} />
        <p className="text-sm">{text}</p>
      </div>
    </div>
  );
}

function Shell() {
  const route = useRoute();
  const client = useHa((s) => s.client);
  const section = '/' + (route.split('/')[1] ?? '');

  let page: React.ReactNode;
  const parts = route.split('/');
  if (route.startsWith('/automations/new')) page = <AutomationEditorPage mode="new" param={parts[3]} />;
  else if (route.startsWith('/automations/edit/')) page = <AutomationEditorPage mode="edit" param={parts[3]} />;
  else if (route === '/automations') page = <AutomationsPage />;
  else if (route === '/dashboards') page = <DashboardsPage />;
  else if (route.startsWith('/dashboards/')) page = <DashboardViewPage key={parts[2]} dashKey={parts[2]} startEditing={parts[3] === 'edit'} />;
  else if (route.startsWith('/create')) page = <CreatePage initialType={route.split('/')[2]} editId={route.split('/')[3] === 'edit' ? route.split('/')[4] : undefined} />;
  else if (route === '/entities') page = <EntitiesPage />;
  else if (route === '/settings') page = <SettingsPage />;
  else if (route.startsWith('/spotify')) page = <SpotifyPage playlistId={parts[2] === 'playlist' ? parts[3] : undefined} />;
  else page = <HomePage />;


  return (
    <div className="min-h-dvh md:pl-64">
      {/* Barra lateral (escritorio) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface/60 p-4 backdrop-blur md:flex">
        <a href="#/" className="mb-8 flex items-center gap-3 px-2 pt-2">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accent text-accent-fg">
            <Icon name="mdi:home-variant" size={24} />
          </span>
          <span className="text-lg font-semibold tracking-tight">Consus Home</span>
        </a>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => {
            const active = section === n.path;
            return (
              <a
                key={n.path}
                href={`#${n.path}`}
                aria-current={active ? 'page' : undefined}
                className={cx('flex items-center gap-3 rounded-2xl px-3 py-2.5 font-medium transition', active ? 'bg-surface-3 text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg')}
              >
                <Icon name={active ? n.activeIcon : n.icon} size={22} />
                {n.label}
              </a>
            );
          })}
        </nav>
        <button onClick={() => navigate('/create')} className="mb-4 flex items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-3 font-medium text-accent-fg shadow-[0_10px_30px_-12px_var(--accent)] transition hover:brightness-110">
          <Icon name="mdi:plus" size={20} /> Nueva entidad
        </button>
        <div className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
          <span className={cx('h-2 w-2 shrink-0 rounded-full', client?.mode === 'demo' ? 'bg-amber-400' : 'bg-success')} />
          <span className="truncate">{client?.mode === 'demo' ? 'Modo demostración' : client?.url}</span>
        </div>
      </aside>

      {/* Todas las pantallas comparten el mismo ancho (el de 4 columnas de un panel de HA) y quedan alineadas a la izquierda de ese contenedor. */}
      <main className="mx-auto w-full max-w-[2160px] px-4 pb-32 pt-6 md:px-8 md:pb-16 md:pt-8">
        {client?.mode === 'demo' && (
          <div className="mb-6 mr-24 flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-sm md:hidden">
            <Icon name="mdi:flask-outline" size={18} className="text-amber-400" /> Modo demostración
          </div>
        )}
        {page}
      </main>

      {/* Barra inferior (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
        <div className="grid grid-cols-5">
          {NAV.filter((n) => MOBILE_NAV.includes(n.path)).sort((a, b) => MOBILE_NAV.indexOf(a.path) - MOBILE_NAV.indexOf(b.path)).map((n) => {
            const active = section === n.path;
            return (
              <a key={n.path} href={`#${n.path}`} aria-current={active ? 'page' : undefined} className={cx('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium', active ? 'text-fg' : 'text-faint')}>
                {n.path === '/create' ? (
                  <span className="-mt-1 grid h-9 w-12 place-items-center rounded-2xl bg-accent text-accent-fg">
                    <Icon name="mdi:plus" size={24} />
                  </span>
                ) : (
                  <Icon name={active ? n.activeIcon : n.icon} size={24} />
                )}
                {n.short ?? n.label}
              </a>
            );
          })}
        </div>
      </nav>

      <a href="#/spotify" aria-label="Spotify" className="fixed right-15 top-3 z-30 grid h-10 w-10 place-items-center rounded-full border border-line bg-surface/80 text-muted backdrop-blur md:hidden">
        <Icon name="mdi:spotify" size={22} />
      </a>
      <a href="#/settings" aria-label="Ajustes" className="fixed right-3 top-3 z-30 grid h-10 w-10 place-items-center rounded-full border border-line bg-surface/80 text-muted backdrop-blur md:hidden">
        <Icon name="mdi:cog-outline" size={22} />
      </a>

      <EntitySheet />
      <Toasts />
    </div>
  );
}
