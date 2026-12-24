import { useEffect, useMemo, useState } from 'react';
import { ItemEditor, kindIcon, type Section } from '../components/automation/ItemEditor';
import { Icon } from '../components/Icon';
import { Button, cx, EmptyState, IconButton, Segmented, Spinner } from '../components/ui';
import {
  configFromDraft,
  describeAction,
  describeCondition,
  describeTrigger,
  draftFromConfig,
  draftProblems,
  emptyDraft,
  itemProblem,
  RECIPES,
  summarize,
  toYaml,
  type ActionItem,
  type ConditionItem,
  type Ctx,
  type Draft,
  type Mode,
  type Part,
  type TriggerItem,
} from '../ha/automation';
import { errorMessage } from '../ha/realClient';
import { navigate } from '../lib/router';
import { areaIdOf, runService, useHa } from '../store';

type AnyItem = TriggerItem | ConditionItem | ActionItem;

/** /automations/new, /automations/new/<receta>, /automations/edit/<entity_id> */
export function AutomationEditorPage({ mode, param }: { mode: 'new' | 'edit'; param?: string }) {
  const client = useHa((s) => s.client);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setDraft(null);
    setNotFound(false);
    if (mode === 'new') {
      const recipe = RECIPES.find((r) => r.id === param);
      if (!recipe) return setDraft(emptyDraft());
      const s = useHa.getState();
      setDraft(recipe.build({ entities: s.entities, registry: s.registry, areaOf: (id) => areaIdOf(id, s.registry, s.devices) }));
      return;
    }
    if (!client || !param) return;
    let alive = true;
    void client.getAutomationConfig(param).then((cfg) => {
      if (!alive) return;
      if (cfg) setDraft(draftFromConfig(cfg));
      else setNotFound(true);
    });
    return () => {
      alive = false;
    };
  }, [mode, param, client]);

  if (notFound) {
    return (
      <EmptyState icon="mdi:file-code-outline" title="No se puede editar acá" action={<Button onClick={() => navigate('/automations')}>Volver</Button>}>
        Esta automatización está escrita en YAML sin un <span className="font-mono">id</span>, así que Home Assistant no la expone para editar.
      </EmptyState>
    );
  }
  if (!draft) {
    return (
      <div className="grid h-64 place-items-center text-muted">
        <Spinner size={28} />
      </div>
    );
  }
  return <Editor key={param ?? 'new'} initial={draft} entityId={mode === 'edit' ? param : undefined} />;
}

function Editor({ initial, entityId }: { initial: Draft; entityId?: string }) {
  const client = useHa((s) => s.client);
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const toast = useHa((s) => s.toast);
  const [d, setD] = useState<Draft>(initial);
  const [editing, setEditing] = useState<{ section: Section; index: number | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [showYaml, setShowYaml] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dirty, setDirty] = useState(!entityId);

  const ctx: Ctx = { entities, registry };
  const problems = draftProblems(d);
  const config = useMemo(() => configFromDraft(d), [d]);

  const update = (patch: Partial<Draft>) => {
    setD((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };
  const listKey = (s: Section) => (s === 'trigger' ? 'triggers' : s === 'condition' ? 'conditions' : 'actions') as 'triggers' | 'conditions' | 'actions';

  const saveItem = (section: Section, index: number | null, item: AnyItem) => {
    const key = listKey(section);
    const list = [...(d[key] as AnyItem[])];
    if (index == null) list.push(item);
    else list[index] = item;
    update({ [key]: list } as Partial<Draft>);
    setEditing(null);
  };
  const removeItem = (section: Section, index: number) => {
    const key = listKey(section);
    update({ [key]: (d[key] as AnyItem[]).filter((_, i) => i !== index) } as Partial<Draft>);
  };
  const moveItem = (section: Section, index: number, dir: -1 | 1) => {
    const key = listKey(section);
    const list = [...(d[key] as AnyItem[])];
    const j = index + dir;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    update({ [key]: list } as Partial<Draft>);
  };

  const save = async () => {
    setTried(true);
    if (problems.length || !client) return;
    setSaving(true);
    try {
      await client.saveAutomation(config);
      toast(`"${d.alias.trim()}" guardada`, 'success');
      setDirty(false);
      navigate('/automations');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!client || !d.id) return;
    try {
      await client.deleteAutomation(d.id);
      toast('Automatización eliminada', 'success');
      navigate('/automations');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const current = editing ? (editing.index == null ? null : (d[listKey(editing.section)] as AnyItem[])[editing.index]) : null;

  return (
    <div className="max-w-6xl">
      <button onClick={() => navigate('/automations')} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <Icon name="mdi:arrow-left" size={18} /> Automatizaciones
      </button>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <div>
            <input
              className={cx('w-full bg-transparent text-3xl font-semibold tracking-tight outline-none placeholder:text-faint', tried && !d.alias.trim() && 'placeholder:text-danger/60')}
              placeholder="Nombre de la automatización"
              value={d.alias}
              onChange={(e) => update({ alias: e.target.value })}
              autoFocus={!entityId}
            />
            <input className="mt-1 w-full bg-transparent text-sm text-muted outline-none placeholder:text-faint" placeholder="Descripción (opcional)" value={d.description} onChange={(e) => update({ description: e.target.value })} />
          </div>

          <Block
            color="#a78bfa"
            icon="mdi:lightning-bolt"
            title="Cuando…"
            subtitle="Cualquiera de estas cosas la dispara."
            empty="Agregá qué tiene que pasar para que arranque."
            addLabel="Agregar disparador"
            items={d.triggers}
            describe={(i) => describeTrigger(i as TriggerItem, ctx)}
            joiner="o"
            tried={tried}
            onAdd={() => setEditing({ section: 'trigger', index: null })}
            onEdit={(i) => setEditing({ section: 'trigger', index: i })}
            onRemove={(i) => removeItem('trigger', i)}
          />
          <Block
            color="#fbbf24"
            icon="mdi:filter-outline"
            title="Solo si…"
            subtitle="Opcional. Tienen que cumplirse todas."
            empty="Sin condiciones: se ejecuta siempre que se dispare."
            addLabel="Agregar condición"
            items={d.conditions}
            describe={(i) => describeCondition(i as ConditionItem, ctx)}
            joiner="y"
            tried={tried}
            onAdd={() => setEditing({ section: 'condition', index: null })}
            onEdit={(i) => setEditing({ section: 'condition', index: i })}
            onRemove={(i) => removeItem('condition', i)}
          />
          <Block
            color="#34d399"
            icon="mdi:play-circle-outline"
            title="Entonces…"
            subtitle="Se hacen en este orden."
            empty="Agregá qué tiene que hacer la casa."
            addLabel="Agregar acción"
            items={d.actions}
            describe={(i) => describeAction(i as ActionItem, ctx)}
            numbered
            tried={tried}
            onAdd={() => setEditing({ section: 'action', index: null })}
            onEdit={(i) => setEditing({ section: 'action', index: i })}
            onRemove={(i) => removeItem('action', i)}
            onMove={(i, dir) => moveItem('action', i, dir)}
          />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-3xl border border-line bg-surface p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">En resumen</p>
            <p className="leading-relaxed">{summarize(d, ctx)}</p>
          </div>
          <div className="rounded-3xl border border-line bg-surface p-5">
            <p className="mb-1 text-sm font-medium">Si se dispara mientras ya está corriendo</p>
            <p className="mb-3 text-xs text-muted">Por ejemplo, si hay movimiento de nuevo durante la espera.</p>
            <Segmented<Mode>
              value={d.mode}
              onChange={(mode) => update({ mode })}
              options={[
                { value: 'single', label: 'Ignorar' },
                { value: 'restart', label: 'Reiniciar' },
                { value: 'queued', label: 'En cola' },
              ]}
            />
          </div>
          <div className="rounded-3xl border border-line bg-surface">
            <button onClick={() => setShowYaml(!showYaml)} className="flex w-full items-center justify-between px-5 py-4 text-sm font-medium">
              <span className="flex items-center gap-2"><Icon name="mdi:code-braces" size={18} className="text-muted" /> Ver en YAML</span>
              <Icon name={showYaml ? 'mdi:chevron-up' : 'mdi:chevron-down'} size={20} className="text-muted" />
            </button>
            {showYaml && <pre className="max-h-80 overflow-auto border-t border-line px-5 py-4 font-mono text-xs leading-relaxed">{toYaml(config)}</pre>}
          </div>
          {entityId && (
            <div className="flex flex-wrap gap-2">
              <Button icon="mdi:play" onClick={() => void runService('automation', 'trigger', entityId)} disabled={dirty} title={dirty ? 'Guardá primero los cambios' : undefined}>
                Probar ahora
              </Button>
              {confirmDelete ? (
                <Button variant="danger" icon="mdi:delete" onClick={() => void remove()}>Confirmar</Button>
              ) : (
                <Button variant="ghost" icon="mdi:delete-outline" onClick={() => setConfirmDelete(true)}>Eliminar</Button>
              )}
            </div>
          )}
        </aside>
      </div>

      <div className="sticky bottom-20 z-10 mt-6 flex items-center gap-3 rounded-3xl border border-line bg-surface/90 p-3 shadow-xl backdrop-blur md:bottom-4 lg:mr-[372px]">
        <p className={cx('flex-1 px-2 text-sm', tried && problems.length ? 'text-danger' : 'text-muted')}>
          {tried && problems.length ? problems[0] : dirty ? 'Hay cambios sin guardar.' : 'Todo guardado.'}
        </p>
        <Button variant="primary" size="lg" icon="mdi:content-save-outline" loading={saving} onClick={() => void save()} disabled={!dirty && !!entityId}>
          Guardar
        </Button>
      </div>

      {editing && <ItemEditor section={editing.section} item={current} onClose={() => setEditing(null)} onSave={(item) => saveItem(editing.section, editing.index, item)} />}
    </div>
  );
}

function Sentence({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.b ? (
          <b key={i} className="font-semibold text-fg">
            {p.t}
          </b>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

interface BlockProps {
  color: string;
  icon: string;
  title: string;
  subtitle: string;
  empty: string;
  addLabel: string;
  items: AnyItem[];
  describe: (i: AnyItem) => Part[];
  joiner?: string;
  numbered?: boolean;
  tried: boolean;
  onAdd: () => void;
  onEdit: (i: number) => void;
  onRemove: (i: number) => void;
  onMove?: (i: number, dir: -1 | 1) => void;
}

export function Block({ color, icon, title, subtitle, empty, addLabel, items, describe, joiner, numbered, tried, onAdd, onEdit, onRemove, onMove }: BlockProps) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-4 sm:p-5" style={{ ['--block' as string]: color }}>
      <header className="mb-4 flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--block)_18%,transparent)] text-[var(--block)]">
          <Icon name={icon} size={20} />
        </span>
        <div>
          <h2 className="font-semibold leading-tight">{title}</h2>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>
      </header>
      {items.length === 0 && <p className="mb-3 rounded-2xl border border-dashed border-line px-4 py-4 text-center text-sm text-faint">{empty}</p>}
      <ol className="space-y-2">
        {items.map((item, i) => {
          const problem = itemProblem(item);
          return (
            <li key={item.uid}>
              {i > 0 && joiner && <div className="py-1 pl-14 text-xs font-semibold uppercase tracking-wide text-faint">{joiner}</div>}
              <div className={cx('group flex items-center gap-3 rounded-2xl border bg-surface-2 p-2.5 pr-2 transition', problem && tried ? 'border-danger/50' : problem ? 'border-amber-400/40' : 'border-transparent')}>
                <button type="button" onClick={() => onEdit(i)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-3 text-[var(--block)]">
                    <Icon name={kindIcon(item)} size={20} />
                    {numbered && <span className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-[var(--block)] text-[10px] font-bold text-[#10131a]">{i + 1}</span>}
                  </span>
                  <span className="min-w-0 text-sm text-muted">
                    <Sentence parts={describe(item)} />
                    {problem && <span className="mt-0.5 block text-xs text-amber-400">{problem}</span>}
                  </span>
                </button>
                {onMove && items.length > 1 && (
                  <span className="flex flex-col">
                    <button type="button" onClick={() => onMove(i, -1)} disabled={i === 0} className="text-faint hover:text-fg disabled:opacity-20" aria-label="Subir">
                      <Icon name="mdi:chevron-up" size={18} />
                    </button>
                    <button type="button" onClick={() => onMove(i, 1)} disabled={i === items.length - 1} className="text-faint hover:text-fg disabled:opacity-20" aria-label="Bajar">
                      <Icon name="mdi:chevron-down" size={18} />
                    </button>
                  </span>
                )}
                <IconButton type="button" icon="mdi:close" label="Quitar" onClick={() => onRemove(i)} className="h-9 w-9 hover:text-danger" />
              </div>
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="ghost" size="sm" icon="mdi:plus" className="mt-3 !text-[var(--block)]" onClick={onAdd}>
        {addLabel}
      </Button>
    </section>
  );
}
