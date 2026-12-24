import { useEffect, useMemo, useRef, useState } from 'react';
import { AreaSelect } from '../components/AreaSelect';
import { EntityPicker } from '../components/EntityPicker';
import { Icon } from '../components/Icon';
import { IconPicker } from '../components/IconPicker';
import { SceneEditor } from '../components/SceneEditor';
import { ScriptEditor } from '../components/ScriptEditor';
import { IrClimateSetup } from '../components/IrClimateSetup';
import { Tile } from '../components/Tile';
import { Button, cx, FieldLabel, Segmented, Spinner, Switch } from '../components/ui';
import { CREATABLES, type Creatable, type FieldDef, type Values } from '../ha/creatables';
import { entityName } from '../ha/domains';
import { errorMessage } from '../ha/realClient';
import type { EntityRegistryEntry, HassEntity, TemplateResult } from '../ha/types';
import { slugify } from '../lib/format';
import { navigate } from '../lib/router';
import { useHa } from '../store';

const GROUPS: Array<{ id: Creatable['group']; title: string; subtitle: string }> = [
  { id: 'Controles', title: 'Controles virtuales', subtitle: 'Valores que vos manejás y tus automatizaciones leen.' },
  { id: 'Utilidades', title: 'Utilidades', subtitle: 'Herramientas para el día a día.' },
  { id: 'Avanzado', title: 'Combinar entidades', subtitle: 'Creá entidades nuevas a partir de las que ya tenés.' },
];

/** /create, /create/<tipo>, /create/<tipo>/edit/<entity_id> */
export function CreatePage({ initialType, editId }: { initialType?: string; editId?: string }) {
  const [type, setType] = useState<Creatable | null>(() => CREATABLES.find((c) => c.id === initialType) ?? null);
  const [created, setCreated] = useState<string | null>(null);

  useEffect(() => {
    setType(CREATABLES.find((c) => c.id === initialType) ?? null);
    setCreated(null);
  }, [initialType]);

  if (type && editId) return <EditExisting key={editId} type={type} entityId={editId} />;
  if (created) return <Done entityId={created} onAnother={() => { setCreated(null); navigate('/create'); }} />;
  if (type) return <Configure key={type.id} type={type} onBack={() => navigate('/create')} onCreated={setCreated} />;

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Crear</h1>
        <p className="mt-1 text-muted">Elegí qué querés agregar a tu casa. Te guiamos paso a paso y ves el resultado mientras lo configurás.</p>
      </header>
      <CreatableGrid onPick={(c) => navigate(`/create/${c.id}`)} />
      <section>
        <h2 className="text-lg font-semibold">Más</h2>
        <p className="mb-4 text-sm text-muted">Otras cosas que podés armar.</p>
        <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
          {[
            { to: '/automations/new', icon: 'mdi:robot', title: 'Automatización', description: 'Que la casa reaccione sola: cuando pase algo, si se cumple una condición, hacé esto.', examples: 'Luces con movimiento · Aviso de puerta abierta' },
            { to: '/dashboards', icon: 'mdi:view-dashboard', title: 'Panel', description: 'Un dashboard con las tarjetas que quieras, también visible en Home Assistant.', examples: 'Tablet de la cocina · Seguridad · Energía' },
          ].map((c) => (
            <button key={c.to} onClick={() => navigate(c.to)} className="group flex items-start gap-4 rounded-3xl border border-line bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/50">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent transition group-hover:bg-accent group-hover:text-accent-fg">
                <Icon name={c.icon} size={26} />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{c.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{c.description}</span>
                <span className="mt-2 block text-xs text-faint">{c.examples}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Los tipos de entidad que se pueden crear, agrupados. */
export function CreatableGrid({ onPick, compact }: { onPick: (c: Creatable) => void; compact?: boolean }) {
  return (
    <>
      {GROUPS.map((g) => (
        <section key={g.id}>
          <h2 className={cx('font-semibold', compact ? 'text-base' : 'text-lg')}>{g.title}</h2>
          <p className={cx('text-sm text-muted', compact ? 'mb-3' : 'mb-4')}>{g.subtitle}</p>
          <div className={cx('grid gap-3', compact ? 'sm:grid-cols-2' : 'sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]')}>
            {CREATABLES.filter((c) => c.group === g.id).map((c) => (
              <button
                key={c.id}
                onClick={() => onPick(c)}
                className="group flex items-start gap-4 rounded-3xl border border-line bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[0_12px_32px_-16px_var(--accent)]"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent transition group-hover:bg-accent group-hover:text-accent-fg">
                  <Icon name={c.icon} size={26} />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{c.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{c.description}</span>
                  {!compact && <span className="mt-2 block text-xs text-faint">{c.examples}</span>}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------

/** Edición de una entidad existente (escena, script): carga lo guardado y abre el mismo formulario. */
function EditExisting({ type, entityId }: { type: Creatable; entityId: string }) {
  const client = useHa((s) => s.client);
  const entry = useHa((s) => s.registry[entityId]);
  const openEntity = useHa((s) => s.openEntity);
  const toast = useHa((s) => s.toast);
  const [loaded, setLoaded] = useState<Awaited<ReturnType<NonNullable<Creatable['load']>>> | 'error' | undefined>();
  const ready = !!client && !!entry;

  useEffect(() => {
    if (!ready || !type.load) return;
    let alive = true;
    type.load(client, entry).then(
      (r) => alive && setLoaded(r ?? 'error'),
      () => alive && setLoaded('error'),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, type, entityId]);

  const back = () => (history.length > 1 ? history.back() : navigate('/'));

  if (!type.load || loaded === 'error') {
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <Icon name="mdi:alert-circle-outline" size={42} className="mx-auto text-amber-400" />
        <h1 className="mt-4 text-xl font-semibold">No se puede editar desde acá</h1>
        <p className="mt-1 text-sm text-muted">
          No encontré la configuración de <span className="font-mono">{entityId}</span> en Home Assistant. Si está definida en YAML a mano, editala ahí.
        </p>
        <Button className="mt-6" icon="mdi:arrow-left" onClick={back}>Volver</Button>
      </div>
    );
  }
  if (!loaded || !entry) {
    return (
      <div className="grid place-items-center py-20">
        <Spinner />
      </div>
    );
  }
  return (
    <Configure
      type={type}
      edit={{ entry, ...loaded }}
      onBack={back}
      onCreated={(id) => {
        toast('Cambios guardados', 'success');
        back();
        setTimeout(() => openEntity(id), 50);
      }}
    />
  );
}

/** Formulario para crear una entidad de un tipo. embedded: dentro de una ventana (p. ej. desde la edición de un panel). */
export function Configure({
  type,
  onBack,
  onCreated,
  embedded,
  edit,
}: {
  type: Creatable;
  onBack: () => void;
  onCreated: (id: string) => void;
  embedded?: boolean;
  /** Editar una entidad existente con lo que ya tiene guardado. */
  edit?: { entry: EntityRegistryEntry; name: string; icon: string | null; values: Values };
}) {
  const client = useHa((s) => s.client);
  const entities = useHa((s) => s.entities);
  const toast = useHa((s) => s.toast);
  const [name, setName] = useState(edit?.name ?? '');
  const [icon, setIcon] = useState<string | null>(edit?.icon ?? null);
  const [area, setArea] = useState<string | null>(edit?.entry.area_id ?? null);
  const [values, setValues] = useState<Values>(() => structuredClone(edit ? { ...type.defaults, ...edit.values } : type.defaults));
  const [live, setLive] = useState<TemplateResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);

  const set = (key: string, v: unknown) => setValues((prev) => ({ ...prev, [key]: v }));
  const error = !name.trim() ? 'Ponele un nombre.' : type.validate(values);
  const domain = type.resultDomain(values);
  const entityId = edit ? edit.entry.entity_id : `${domain}.${slugify(name) || '…'}`;
  const nameExists = !edit && !!entities[entityId];

  // Plantillas: render en vivo contra Home Assistant.
  useEffect(() => {
    if (!type.live || !client) return;
    const tpl = String(values.state ?? '').trim();
    if (!tpl) {
      setLive(null);
      return;
    }
    let unsub: (() => void) | undefined;
    const t = setTimeout(() => {
      unsub = client.renderTemplate(tpl, setLive);
    }, 400);
    return () => {
      clearTimeout(t);
      unsub?.();
    };
  }, [type.live, client, values.state]);

  const previewEntity = useMemo<HassEntity>(() => {
    const p = type.preview(values, entities);
    let state = p.state;
    if (type.live && live?.result != null) {
      state = domain === 'binary_sensor' ? (/^(true|on|yes|1)$/i.test(live.result) ? 'on' : 'off') : live.result;
    }
    const now = new Date().toISOString();
    return {
      entity_id: `${domain}.preview`,
      state,
      attributes: { friendly_name: name.trim() || type.title, ...(icon ? { icon } : {}), ...p.attributes },
      last_changed: now,
      last_updated: now,
      context: { id: '', parent_id: null, user_id: null },
    } as HassEntity;
  }, [type, values, entities, live, domain, name, icon]);

  const submit = async () => {
    setTouched(true);
    if (error || !client) return;
    setSubmitting(true);
    try {
      const id = await type.create(client, name.trim(), icon, values, edit?.entry);
      const changes: { icon?: string; area_id?: string | null } = {};
      if (icon && !type.iconOnCreate) changes.icon = icon;
      if (edit ? area !== (edit.entry.area_id ?? null) : area) changes.area_id = area;
      if (Object.keys(changes).length) {
        try {
          await client.updateEntity(id, changes);
        } catch (e) {
          toast(`Se creó, pero no se pudo asignar habitación/ícono: ${errorMessage(e)}`, 'error');
        }
      }
      onCreated(id);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={embedded ? undefined : 'max-w-6xl'}>
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <Icon name="mdi:arrow-left" size={18} /> {edit ? 'Volver' : 'Tipos de entidad'}
      </button>
      <header className={cx('flex items-center gap-4', embedded ? 'mb-6' : 'mb-8')}>
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-accent">
          <Icon name={type.icon} size={30} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{edit ? `Editar ${type.title.toLowerCase()}: ${edit.name}` : `Nuevo: ${type.title.toLowerCase()}`}</h1>
          <p className="text-sm text-muted">{type.description}</p>
        </div>
      </header>

      <div className={cx('grid gap-8', embedded ? 'md:grid-cols-[minmax(0,1fr)_240px]' : 'lg:grid-cols-[minmax(0,1fr)_320px]')}>
        <form
          className="space-y-7"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Step n={1} title="¿Cómo se llama?">
            <input
              autoFocus={!edit}
              className="field !py-3.5 !text-lg"
              placeholder={type.examples.split(' · ')[0]}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={touched && !name.trim()}
            />
            <p className={cx('mt-2 text-xs', nameExists ? 'text-amber-400' : 'text-faint')}>
              {edit ? (
                <>Es <span className="font-mono text-muted">{entityId}</span>; cambiar el nombre no cambia el id, así que lo que ya lo usa sigue andando.</>
              ) : nameExists ? (
                <>Ya existe <span className="font-mono">{entityId}</span>; Home Assistant le agregará un sufijo.</>
              ) : (
                <>Se creará como <span className="font-mono text-muted">{entityId}</span></>
              )}
            </p>
          </Step>

          {type.fields.length > 0 && (
            <Step n={2} title="Configuración">
              <div className="grid gap-5 sm:grid-cols-2">
                {type.fields
                  .filter((f) => !f.showIf || f.showIf(values))
                  .map((f) => (
                    <div key={f.key} className={cx(['number', 'text', 'select'].includes(f.kind) ? '' : 'sm:col-span-2')}>
                      <FieldInput field={f} values={values} set={set} live={live} />
                    </div>
                  ))}
              </div>
            </Step>
          )}

          <Step n={type.fields.length > 0 ? 3 : 2} title="Apariencia y ubicación">
            <div className="space-y-5">
              <div>
                <FieldLabel>Ícono</FieldLabel>
                <IconPicker value={icon} onChange={setIcon} suggestions={type.iconSuggestions} fallback={type.icon} />
              </div>
              <div>
                <FieldLabel help="Para encontrarla agrupada en Inicio.">Habitación</FieldLabel>
                <AreaSelect value={area} onChange={setArea} />
              </div>
            </div>
          </Step>

          <div className={cx('sticky z-10', embedded ? 'bottom-0' : 'bottom-20 md:bottom-4')}>
          <div className="flex items-center gap-3 rounded-3xl border border-line bg-surface/90 p-3 shadow-xl backdrop-blur">
            <p className={cx('flex-1 px-2 text-sm', touched && error ? 'text-danger' : 'text-muted')}>{error ?? (edit ? 'Listo para guardar.' : 'Todo listo para crear.')}</p>
            <Button type="submit" variant="primary" size="lg" loading={submitting} disabled={!!error && touched} icon="mdi:check">
              {edit ? 'Guardar cambios' : embedded ? 'Crear y agregar al panel' : 'Crear'}
            </Button>
          </div>
          </div>
        </form>

        <aside className={cx('order-first', embedded ? 'md:order-none' : 'lg:order-none')}>
          <div className={embedded ? 'md:sticky md:top-0' : 'lg:sticky lg:top-6'}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-faint">Vista previa</p>
            <div className="max-w-[220px]">
              <Tile entity={previewEntity} preview />
            </div>
            <p className="mt-3 text-xs text-faint">{embedded ? 'Así se va a ver la tarjeta.' : 'Así se va a ver en Inicio.'}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5">
      <h2 className="mb-4 flex items-center gap-3 font-semibold">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-surface-3 text-sm text-muted">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------

function FieldInput({ field: f, values, set, live }: { field: FieldDef; values: Values; set: (k: string, v: unknown) => void; live: TemplateResult | null }) {
  const id = `f-${f.key}`;
  const v = values[f.key];
  switch (f.kind) {
    case 'text':
      return (
        <>
          <FieldLabel htmlFor={id} help={f.help}>{f.label}</FieldLabel>
          <input id={id} className="field" placeholder={f.placeholder} value={v ?? ''} onChange={(e) => set(f.key, e.target.value)} />
        </>
      );
    case 'number':
      return (
        <>
          <FieldLabel htmlFor={id} help={f.help}>{f.label}</FieldLabel>
          <input id={id} type="number" inputMode="decimal" step={f.step ?? 'any'} className="field" placeholder={f.placeholder} value={v ?? ''} onChange={(e) => set(f.key, e.target.value)} />
        </>
      );
    case 'toggle':
      return (
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-surface-2 px-4 py-3">
          <span>
            <span className="block text-sm font-medium">{f.label}</span>
            {f.help && <span className="block text-xs text-muted">{f.help}</span>}
          </span>
          <Switch checked={!!v} onChange={(c) => set(f.key, c)} label={f.label} />
        </label>
      );
    case 'segmented':
      return (
        <>
          <FieldLabel help={f.help}>{f.label}</FieldLabel>
          <Segmented value={v} options={f.options} onChange={(nv) => set(f.key, nv)} className="flex-wrap" />
        </>
      );
    case 'select':
      return (
        <>
          <FieldLabel htmlFor={id} help={f.help}>{f.label}</FieldLabel>
          <select id={id} className="field" value={v ?? ''} onChange={(e) => set(f.key, e.target.value)}>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </>
      );
    case 'options':
      return <OptionsEditor label={f.label} help={f.help} value={v as string[]} onChange={(nv) => set(f.key, nv)} />;
    case 'duration':
      return <DurationInput label={f.label} value={v as string} onChange={(nv) => set(f.key, nv)} />;
    case 'template':
      return <TemplateEditor field={f} value={v ?? ''} onChange={(nv) => set(f.key, nv)} live={live} />;
    case 'scene':
      return <SceneEditor value={v} onChange={(nv) => set(f.key, nv)} />;
    case 'script':
      return <ScriptEditor value={v} onChange={(nv) => set(f.key, nv)} />;
    case 'ir_climate':
      return <IrClimateSetup value={v} onChange={(nv) => set(f.key, nv)} />;
    case 'entities': {
      const selected = (v as string[]) ?? [];
      const domain = values[f.domainKey] as string;
      return (
        <>
          <FieldLabel help={`${selected.length} seleccionada${selected.length === 1 ? '' : 's'}`}>{f.label}</FieldLabel>
          <EntityPicker
            key={domain}
            domains={[domain]}
            selected={selected}
            onToggle={(eid) => set(f.key, selected.includes(eid) ? selected.filter((x) => x !== eid) : [...selected, eid])}
          />
        </>
      );
    }
  }
}

function OptionsEditor({ label, help, value, onChange }: { label: string; help?: string; value: string[]; onChange: (v: string[]) => void }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const focusNext = useRef<number | null>(null);
  useEffect(() => {
    if (focusNext.current != null) {
      refs.current[focusNext.current]?.focus();
      focusNext.current = null;
    }
  });
  return (
    <div>
      <FieldLabel help={help}>{label}</FieldLabel>
      <div className="space-y-2">
        {value.map((opt, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-6 text-center text-sm text-faint tabular-nums">{i + 1}</span>
            <input
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="field"
              placeholder={['En casa', 'Fuera', 'Durmiendo', 'De vacaciones'][i] ?? `Opción ${i + 1}`}
              value={opt}
              onChange={(e) => onChange(value.map((o, j) => (j === i ? e.target.value : o)))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const next = [...value];
                  next.splice(i + 1, 0, '');
                  focusNext.current = i + 1;
                  onChange(next);
                } else if (e.key === 'Backspace' && !opt && value.length > 1) {
                  e.preventDefault();
                  focusNext.current = Math.max(0, i - 1);
                  onChange(value.filter((_, j) => j !== i));
                }
              }}
            />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} disabled={value.length <= 1} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-faint hover:bg-surface-2 hover:text-danger disabled:opacity-30" aria-label="Quitar opción">
              <Icon name="mdi:close" size={18} />
            </button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon="mdi:plus"
        className="mt-2"
        onClick={() => {
          focusNext.current = value.length;
          onChange([...value, '']);
        }}
      >
        Agregar opción
      </Button>
    </div>
  );
}

function DurationInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [h, m, s] = value.split(':').map(Number);
  const update = (nh: number, nm: number, ns: number) => {
    const pad = (n: number) => String(Math.max(0, Math.floor(n || 0))).padStart(2, '0');
    onChange(`${pad(nh)}:${pad(Math.min(59, nm))}:${pad(Math.min(59, ns))}`);
  };
  const presets: Array<[string, string]> = [['1 min', '00:01:00'], ['5 min', '00:05:00'], ['10 min', '00:10:00'], ['30 min', '00:30:00'], ['1 h', '01:00:00']];
  const box = (val: number, unit: string, onVal: (n: number) => void) => (
    <label className="flex-1">
      <input type="number" min={0} max={unit === 'h' ? 99 : 59} className="field text-center !text-2xl font-semibold tabular-nums" value={val} onChange={(e) => onVal(Number(e.target.value))} />
      <span className="mt-1 block text-center text-xs text-muted">{unit === 'h' ? 'horas' : unit === 'm' ? 'minutos' : 'segundos'}</span>
    </label>
  );
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-start gap-2">
        {box(h, 'h', (n) => update(n, m, s))}
        <span className="pt-3 text-2xl text-faint">:</span>
        {box(m, 'm', (n) => update(h, n, s))}
        <span className="pt-3 text-2xl text-faint">:</span>
        {box(s, 's', (n) => update(h, m, n))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map(([l, p]) => (
          <button key={p} type="button" onClick={() => onChange(p)} className={cx('rounded-full px-3 py-1 text-sm', value === p ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted hover:text-fg')}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function TemplateEditor({ field, value, onChange, live }: { field: Extract<FieldDef, { kind: 'template' }>; value: string; onChange: (v: string) => void; live: TemplateResult | null }) {
  const [picking, setPicking] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (snippet: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + snippet + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };
  const insideBraces = (() => {
    const before = value.slice(0, ref.current?.selectionStart ?? value.length);
    return before.lastIndexOf('{{') > before.lastIndexOf('}}');
  })();

  return (
    <div>
      <FieldLabel help={field.help}>{field.label}</FieldLabel>
      <textarea
        ref={ref}
        rows={3}
        spellCheck={false}
        className="field resize-y font-mono !text-sm leading-relaxed"
        placeholder={field.placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={picking ? 'primary' : 'secondary'} icon="mdi:plus-box-outline" onClick={() => setPicking(!picking)}>
          Insertar entidad
        </Button>
        {field.examples.map((ex) => (
          <button key={ex.label} type="button" onClick={() => onChange(ex.template)} className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted hover:text-fg">
            {ex.label}
          </button>
        ))}
      </div>
      {picking && (
        <div className="mt-3">
          <EntityPicker
            multiple={false}
            selected={[]}
            maxHeight="max-h-56"
            onToggle={(id) => {
              insert(insideBraces ? `states('${id}')` : `{{ states('${id}') }}`);
              setPicking(false);
            }}
          />
        </div>
      )}
      <div
        className={cx(
          'mt-3 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm',
          live?.error ? 'bg-danger/10 text-danger' : 'bg-surface-2',
        )}
        aria-live="polite"
      >
        <Icon name={live?.error ? 'mdi:alert-circle-outline' : 'mdi:eye-outline'} size={20} className="mt-px shrink-0" />
        <div className="min-w-0">
          <div className="text-xs opacity-70">{live?.error ? 'Error en la fórmula' : 'Resultado ahora'}</div>
          <div className="break-words font-mono">{!value.trim() ? <span className="text-faint">Escribí una fórmula para ver el resultado</span> : live ? (live.error ?? (live.result || '(vacío)')) : <Spinner size={16} />}</div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Done({ entityId, onAnother }: { entityId: string; onAnother: () => void }) {
  const entity = useHa((s) => s.entities[entityId]);
  const reg = useHa((s) => s.registry[entityId]);
  const openEntity = useHa((s) => s.openEntity);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <div className="mb-6 grid h-20 w-20 animate-pop place-items-center rounded-full bg-success/15 text-success">
        <Icon name="mdi:check-bold" size={42} />
      </div>
      <h1 className="text-2xl font-semibold">¡Listo!</h1>
      <p className="mt-1 text-muted">
        Creaste <b className="text-fg">{entityName(entity, reg, entityId)}</b>. Ya podés usarla en tus automatizaciones como{' '}
        <span className="font-mono text-sm">{entityId}</span>.
      </p>
      {entity && (
        <div className="mt-8 w-[220px] text-left">
          <Tile entity={entity} reg={reg} />
        </div>
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button variant="primary" icon="mdi:plus" onClick={onAnother}>Crear otra</Button>
        {entity && <Button icon="mdi:tune-variant" onClick={() => openEntity(entityId)}>Abrir</Button>}
        <Button variant="ghost" icon="mdi:home" onClick={() => navigate('/')}>Ir a Inicio</Button>
      </div>
    </div>
  );
}
