import { useMemo, useState } from 'react';
import { errorMessage } from '../ha/realClient';
import { Icon } from '../components/Icon';
import { Button, Segmented } from '../components/ui';
import { useInstallState } from '../lib/pwa';
import { areaIdOf, useHa, type Theme } from '../store';

export function SettingsPage() {
  const client = useHa((s) => s.client);
  const theme = useHa((s) => s.theme);
  const setTheme = useHa((s) => s.setTheme);
  const disconnect = useHa((s) => s.disconnect);
  const areas = useHa((s) => s.areas);
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const devices = useHa((s) => s.devices);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    Object.keys(entities).forEach((id) => {
      const a = areaIdOf(id, registry, devices);
      if (a) m[a] = (m[a] ?? 0) + 1;
    });
    return m;
  }, [entities, registry, devices]);

  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-3xl font-semibold tracking-tight">Ajustes</h1>

      <Card title="Apariencia" icon="mdi:palette-outline">
        <Segmented<Theme>
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'dark', label: 'Oscuro', icon: 'mdi:weather-night' },
            { value: 'light', label: 'Claro', icon: 'mdi:weather-sunny' },
            { value: 'system', label: 'Sistema', icon: 'mdi:monitor' },
          ]}
        />
      </Card>

      <InstallCard />

      <Card title="Habitaciones" icon="mdi:floor-plan">
        <ul className="mb-4 grid gap-2 sm:grid-cols-2">
          {areas.map((a) => (
            <li key={a.area_id} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
              <Icon name={a.icon || 'mdi:texture-box'} size={20} className="text-muted" />
              <span className="flex-1 truncate">{a.name}</span>
              <span className="text-xs text-faint">{counts[a.area_id] ?? 0} entidades</span>
            </li>
          ))}
        </ul>
        <AddArea />
      </Card>

      <Card title="Conexión" icon="mdi:lan-connect">
        <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <span className="h-2.5 w-2.5 rounded-full bg-success shadow-[0_0_10px_var(--success)]" />
          <span className="flex-1 text-sm">
            {client?.mode === 'demo' ? 'Modo demostración (los cambios no se guardan)' : <>Conectado a <span className="font-mono">{client?.url}</span></>}
          </span>
        </div>
        <Button variant="danger" icon="mdi:logout" className="mt-4" onClick={disconnect}>
          {client?.mode === 'demo' ? 'Salir del modo demo' : 'Desconectar'}
        </Button>
      </Card>

      {client?.mode === 'real' && (
        <Card title="¿Falla la creación de sensores o grupos?" icon="mdi:help-circle-outline">
          <p className="text-sm text-muted">
            Los sensores calculados y los grupos se crean con la API REST de Home Assistant, que necesita permitir el origen de esta app (CORS). Agregá esto a{' '}
            <span className="font-mono">configuration.yaml</span> y reiniciá:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-surface-2 p-4 font-mono text-xs leading-relaxed">{`http:
  cors_allowed_origins:
    - ${location.origin}`}</pre>
        </Card>
      )}
    </div>
  );
}

function AddArea() {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!client || !name.trim()) return;
        setBusy(true);
        try {
          const area = await client.createArea(name.trim());
          toast(`Habitación "${area.name}" creada`, 'success');
          setName('');
        } catch (err) {
          toast(errorMessage(err), 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <input className="field" placeholder="Nueva habitación, p. ej. Quincho" value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="primary" icon="mdi:plus" loading={busy} disabled={!name.trim()}>
        Agregar
      </Button>
    </form>
  );
}

function InstallCard() {
  const state = useInstallState();
  const toast = useHa((s) => s.toast);
  return (
    <Card title="App en tu dispositivo" icon="mdi:cellphone-arrow-down">
      {state.kind === 'installed' && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Icon name="mdi:check-circle" size={20} className="text-success" /> Estás usando la app instalada.
        </p>
      )}
      {state.kind === 'available' && (
        <>
          <p className="mb-4 text-sm text-muted">Instalala para abrirla desde la pantalla de inicio o el escritorio, en su propia ventana y sin la barra del navegador.</p>
          <Button
            icon="mdi:download"
            onClick={async () => {
              if (await state.install()) toast('App instalada', 'success');
            }}
          >
            Instalar app
          </Button>
        </>
      )}
      {state.kind === 'ios' && (
        <p className="text-sm text-muted">
          En Safari tocá <Icon name="mdi:export-variant" size={16} className="inline align-text-bottom" /> <b>Compartir</b> y después <b>Agregar a inicio</b>.
        </p>
      )}
      {state.kind === 'insecure' && (
        <p className="text-sm text-muted">
          Para instalarla el navegador pide una conexión segura: abrila con <span className="font-mono">https://</span> (o desde <span className="font-mono">localhost</span>). Por <span className="font-mono">http://</span> a una IP de la red se puede usar igual, pero no instalar.
        </p>
      )}
      {state.kind === 'untrusted' && (
        <p className="text-sm text-muted">
          El navegador no confía en el certificado de esta página, y así no deja instalarla. Instalá el certificado raíz (
          <a className="text-accent underline" href="/consus-ca.crt" download>
            consus-ca.crt
          </a>
          ) como entidad de certificación raíz de confianza, cerrá el navegador del todo y volvé a abrirlo.
        </p>
      )}
      {state.kind === 'manual' && (
        <p className="text-sm text-muted">Para instalarla usá la opción <b>Instalar app</b> o <b>Agregar a pantalla de inicio</b> del menú del navegador.</p>
      )}
    </Card>
  );
}

function Card({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <Icon name={icon} size={20} className="text-muted" />
        {title}
      </h2>
      {children}
    </section>
  );
}
