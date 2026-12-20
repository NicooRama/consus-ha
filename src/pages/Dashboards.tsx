import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { IconPicker } from '../components/IconPicker';
import { Button, cx, EmptyState, FieldLabel, IconButton, Segmented, Sheet, Spinner, Switch } from '../components/ui';
import { DEFAULT_KEY, emptyConfig, generateFromAreas, urlPathFor, type Dashboard } from '../ha/lovelace';
import { errorMessage } from '../ha/realClient';
import { navigate } from '../lib/router';
import { useHa } from '../store';

/** ABM de dashboards de Home Assistant. */
export function DashboardsPage() {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [list, setList] = useState<Dashboard[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [form, setForm] = useState<{ dashboard: Dashboard | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!client) return;
    client
      .listDashboards()
      .then((l) => {
        setList(l);
        setListError(null);
      })
      .catch((e) => {
        setList([]);
        setListError(errorMessage(e));
      });
  }, [client]);

  useEffect(load, [load]);

  const remove = async (d: Dashboard) => {
    if (!client) return;
    try {
      await client.deleteDashboard(d.id);
      toast(`Panel "${d.title}" eliminado`, 'success');
      setConfirmDelete(null);
      load();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Paneles</h1>
          <p className="text-muted">Tus dashboards de Home Assistant. Lo que cambies acá también se ve allá.</p>
        </div>
        <Button variant="primary" icon="mdi:plus" onClick={() => setForm({ dashboard: null })}>
          Nuevo panel
        </Button>
      </header>

      {listError && (
        <div className="flex gap-2 rounded-2xl bg-amber-400/10 p-3 text-sm text-amber-300">
          <Icon name="mdi:alert-outline" size={20} className="shrink-0" />
          No se pudo listar los paneles ({listError}). Para administrarlos hace falta un usuario administrador.
        </div>
      )}

      {!list ? (
        <div className="grid h-40 place-items-center text-muted">
          <Spinner size={28} />
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
          <DashboardCard title="Principal" subtitle="El panel por defecto de Home Assistant" icon="mdi:view-dashboard" onOpen={() => navigate(`/dashboards/${DEFAULT_KEY}`)} badges={[]} />
          {list.map((d) => (
            <DashboardCard
              key={d.id}
              title={d.title}
              subtitle={`/${d.url_path}`}
              icon={d.icon || 'mdi:view-dashboard-outline'}
              onOpen={() => navigate(`/dashboards/${d.url_path}`)}
              badges={[
                ...(d.mode === 'yaml' ? ['YAML · solo lectura'] : []),
                ...(d.require_admin ? ['Solo administradores'] : []),
                ...(!d.show_in_sidebar ? ['Oculto del menú'] : []),
              ]}
              actions={
                d.mode === 'storage' &&
                (confirmDelete === d.id ? (
                  <div className="flex gap-1">
                    <Button size="sm" variant="danger" onClick={() => void remove(d)}>Eliminar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>No</Button>
                  </div>
                ) : (
                  <>
                    <IconButton icon="mdi:pencil-outline" label="Editar datos del panel" onClick={() => setForm({ dashboard: d })} />
                    <IconButton icon="mdi:delete-outline" label="Eliminar panel" onClick={() => setConfirmDelete(d.id)} className="hover:text-danger" />
                  </>
                ))
              }
            />
          ))}
        </ul>
      )}
      {list && list.length === 0 && !listError && (
        <EmptyState icon="mdi:view-dashboard-edit-outline" title="Solo tenés el panel principal" action={<Button variant="primary" icon="mdi:plus" onClick={() => setForm({ dashboard: null })}>Crear un panel</Button>}>
          Armá paneles para cada uso: uno para la tablet de la cocina, otro de seguridad, otro de energía…
        </EmptyState>
      )}

      {form && (
        <DashboardForm
          dashboard={form.dashboard}
          taken={(list ?? []).map((d) => d.url_path)}
          onClose={() => setForm(null)}
          onSaved={(urlPath, isNew) => {
            setForm(null);
            load();
            if (isNew) navigate(`/dashboards/${urlPath}/edit`);
          }}
        />
      )}
    </div>
  );
}

function DashboardCard({ title, subtitle, icon, badges, actions, onOpen }: { title: string; subtitle: string; icon: string; badges: string[]; actions?: React.ReactNode; onOpen: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded-3xl border border-line bg-surface p-3 pr-2 transition hover:border-accent/40">
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent">
          <Icon name={icon} size={26} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate font-mono text-xs text-faint">{subtitle}</span>
          {badges.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {badges.map((b) => (
                <span key={b} className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] text-muted">{b}</span>
              ))}
            </span>
          )}
        </span>
      </button>
      {actions}
    </li>
  );
}

function DashboardForm({ dashboard, taken, onClose, onSaved }: { dashboard: Dashboard | null; taken: string[]; onClose: () => void; onSaved: (urlPath: string, isNew: boolean) => void }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [title, setTitle] = useState(dashboard?.title ?? '');
  const [icon, setIcon] = useState<string | null>(dashboard?.icon ?? null);
  const [sidebar, setSidebar] = useState(dashboard?.show_in_sidebar ?? true);
  const [admin, setAdmin] = useState(dashboard?.require_admin ?? false);
  const [start, setStart] = useState<'areas' | 'empty'>('areas');
  const [busy, setBusy] = useState(false);
  const isNew = !dashboard;
  const urlPath = dashboard?.url_path ?? urlPathFor(title, taken);

  const submit = async () => {
    if (!client || !title.trim()) return;
    setBusy(true);
    try {
      const input = { title: title.trim(), icon, show_in_sidebar: sidebar, require_admin: admin };
      if (dashboard) {
        await client.updateDashboard(dashboard.id, input);
        toast('Panel actualizado', 'success');
      } else {
        await client.createDashboard({ ...input, url_path: urlPath });
        const s = useHa.getState();
        const cfg = start === 'areas' ? generateFromAreas(input.title, s) : emptyConfig(input.title);
        await client.saveDashboardConfig(urlPath, cfg);
        toast(`Panel "${input.title}" creado`, 'success');
      }
      onSaved(urlPath, isNew);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} label={isNew ? 'Nuevo panel' : 'Editar panel'}>
      <header className="flex items-center px-5 pb-2 pt-4">
        <h2 className="flex-1 text-lg font-semibold">{isNew ? 'Nuevo panel' : 'Editar panel'}</h2>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </header>
      <form
        className="space-y-5 overflow-y-auto px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <FieldLabel htmlFor="dash-title">Nombre</FieldLabel>
          <input id="dash-title" autoFocus className="field !text-lg" placeholder="Tablet de la cocina" value={title} onChange={(e) => setTitle(e.target.value)} />
          <p className="mt-1.5 text-xs text-faint">
            Dirección: <span className="font-mono">/{urlPath}</span>
            {!isNew && ' (no se puede cambiar)'}
          </p>
        </div>
        <div>
          <FieldLabel>Ícono</FieldLabel>
          <IconPicker value={icon} onChange={setIcon} fallback="mdi:view-dashboard-outline" suggestions={['mdi:view-dashboard', 'mdi:tablet', 'mdi:shield-home', 'mdi:lightning-bolt', 'mdi:sofa', 'mdi:silverware-fork-knife', 'mdi:baby-face-outline']} />
        </div>
        {isNew && (
          <div>
            <FieldLabel>Contenido inicial</FieldLabel>
            <Segmented
              value={start}
              onChange={setStart}
              options={[
                { value: 'areas', label: 'Por habitaciones', icon: 'mdi:floor-plan' },
                { value: 'empty', label: 'Vacío', icon: 'mdi:checkbox-blank-outline' },
              ]}
            />
            <p className="mt-1.5 text-xs text-muted">{start === 'areas' ? 'Arranca con una sección por habitación y todos sus dispositivos. Después lo ajustás.' : 'Arranca en blanco para armarlo a mano.'}</p>
          </div>
        )}
        <div className="space-y-2">
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
            <span className="text-sm">Mostrar en el menú de Home Assistant</span>
            <Switch checked={sidebar} onChange={setSidebar} label="Mostrar en el menú" />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
            <span className="text-sm">Solo para administradores</span>
            <Switch checked={admin} onChange={setAdmin} label="Solo administradores" />
          </label>
        </div>
        <div className={cx('flex justify-end gap-2 pt-1')}>
          <Button variant="ghost" type="button" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" loading={busy} disabled={!title.trim()} icon="mdi:check">
            {isNew ? 'Crear y editar' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
