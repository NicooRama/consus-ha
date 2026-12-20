import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, cx, EmptyState, Spinner, Switch } from '../components/ui';
import { RECIPES } from '../ha/automation';
import { domainOf, entityName } from '../ha/domains';
import type { HassEntity } from '../ha/types';
import { slugify, timeAgo } from '../lib/format';
import { navigate } from '../lib/router';
import { runService, useHa } from '../store';

export function AutomationsPage() {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const [query, setQuery] = useState('');

  const automations = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => domainOf(e.entity_id) === 'automation')
        .sort((a, b) => entityName(a, registry[a.entity_id]).localeCompare(entityName(b, registry[b.entity_id]), 'es')),
    [entities, registry],
  );
  const q = slugify(query);
  const shown = automations.filter((a) => !q || slugify(entityName(a, registry[a.entity_id])).includes(q));

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Automatizaciones</h1>
          <p className="text-muted">Que la casa haga cosas sola: "cuando pase esto, si se cumple aquello, hacé esto otro".</p>
        </div>
        <Button variant="primary" icon="mdi:plus" onClick={() => navigate('/automations/new')}>
          Nueva automatización
        </Button>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-faint">Empezá con una receta</h2>
        <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(240px,1fr))] md:px-0">
          {RECIPES.map((r) => (
            <button
              key={r.id}
              onClick={() => navigate(`/automations/new/${r.id}`)}
              className="group w-56 shrink-0 rounded-3xl border border-line bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/50 md:w-auto"
            >
              <span className="mb-3 grid h-10 w-10 place-items-center rounded-2xl bg-accent/12 text-accent transition group-hover:bg-accent group-hover:text-accent-fg">
                <Icon name={r.icon} size={22} />
              </span>
              <span className="block font-semibold">{r.title}</span>
              <span className="mt-1 block text-xs text-muted">{r.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Tus automatizaciones <span className="text-sm font-normal text-faint">{automations.length}</span></h2>
          {automations.length > 6 && (
            <input type="search" className="field !w-56 !py-2" placeholder="Buscar…" value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
        </div>
        {automations.length === 0 ? (
          <EmptyState icon="mdi:robot-outline" title="Todavía no hay automatizaciones" action={<Button variant="primary" icon="mdi:plus" onClick={() => navigate('/automations/new')}>Crear la primera</Button>}>
            Elegí una receta de arriba o armá una desde cero.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(440px,1fr))]">
            {shown.map((a) => (
              <AutomationRow key={a.entity_id} a={a} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AutomationRow({ a }: { a: HassEntity }) {
  const reg = useHa((s) => s.registry[a.entity_id]);
  const toast = useHa((s) => s.toast);
  const openEntity = useHa((s) => s.openEntity);
  const [busy, setBusy] = useState(false);
  const on = a.state === 'on';
  const running = (a.attributes.current ?? 0) > 0;
  const editable = !!a.attributes.id;
  const name = entityName(a, reg);

  const open = () => (editable ? navigate(`/automations/edit/${a.entity_id}`) : openEntity(a.entity_id, 'info'));

  return (
    <li className={cx('flex items-center gap-3 rounded-3xl border bg-surface p-3 pr-4 transition', on ? 'border-line' : 'border-line opacity-70')}>
      <button onClick={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', on ? 'bg-[#60a5fa] text-[#10131a]' : 'bg-surface-3 text-muted')}>
          {running ? <Spinner size={20} /> : <Icon name={on ? 'mdi:robot' : 'mdi:robot-off-outline'} size={22} />}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-xs text-muted">
            {running ? 'Ejecutándose…' : a.attributes.last_triggered ? `Última vez ${timeAgo(a.attributes.last_triggered)}` : 'Nunca se ejecutó'}
            {!editable && ' · definida en YAML'}
          </span>
        </span>
      </button>
      <button
        onClick={async () => {
          setBusy(true);
          if (await runService('automation', 'trigger', a.entity_id)) toast(`"${name}" ejecutada`, 'success');
          setBusy(false);
        }}
        disabled={busy}
        title="Ejecutar ahora (sin revisar condiciones)"
        aria-label={`Ejecutar ${name}`}
        className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-3 hover:text-fg"
      >
        {busy ? <Spinner size={18} /> : <Icon name="mdi:play" size={22} />}
      </button>
      <Switch checked={on} onChange={(c) => void runService('automation', c ? 'turn_on' : 'turn_off', a.entity_id)} label={on ? 'Desactivar' : 'Activar'} />
    </li>
  );
}
