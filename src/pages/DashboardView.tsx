import { useCallback, useEffect, useState } from 'react';
import { CardEditor } from '../components/lovelace/CardEditor';
import { LovelaceCard } from '../components/lovelace/LovelaceCard';
import { Icon } from '../components/Icon';
import { Button, cx, EmptyState, IconButton, Spinner } from '../components/ui';
import {
  cardLabel,
  generateFromAreas,
  isSmallCard,
  keyToUrlPath,
  newSection,
  newView,
  viewSections,
  withSections,
  type Dashboard,
  type LCard,
  type LovelaceConfig,
  type LSection,
  type LView,
} from '../ha/lovelace';
import { errorMessage } from '../ha/realClient';
import { navigate } from '../lib/router';
import { useHa } from '../store';

/** /dashboards/<url_path | lovelace>[/edit] */
export function DashboardViewPage({ dashKey, startEditing }: { dashKey: string; startEditing: boolean }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const urlPath = keyToUrlPath(dashKey);
  const [meta, setMeta] = useState<Dashboard | null>(null);
  const [config, setConfig] = useState<LovelaceConfig | null | undefined>(undefined); // undefined = cargando
  const [error, setError] = useState<string | null>(null);
  const [viewIndex, setViewIndex] = useState(0);
  const [draft, setDraft] = useState<LovelaceConfig | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setError(null);
    try {
      const [cfg, list] = await Promise.all([client.getDashboardConfig(urlPath), client.listDashboards().catch(() => [] as Dashboard[])]);
      setConfig(cfg);
      setMeta(list.find((d) => d.url_path === urlPath) ?? null);
      return cfg;
    } catch (e) {
      setError(errorMessage(e));
      setConfig(null);
      return null;
    }
  }, [client, urlPath]);

  useEffect(() => {
    setConfig(undefined);
    setDraft(null);
    setViewIndex(0);
    void load().then((cfg) => {
      if (startEditing && cfg) setDraft(structuredClone(cfg));
    });
  }, [load, startEditing]);

  const readOnly = meta?.mode === 'yaml';
  const title = urlPath ? (meta?.title ?? config?.title ?? urlPath) : 'Principal';
  const shown = draft ?? config;
  const views = shown?.views ?? [];
  const view = views[Math.min(viewIndex, Math.max(0, views.length - 1))];
  const haLink = client?.mode === 'real' ? `${client.url}/${urlPath ?? 'lovelace'}/${view?.path ?? viewIndex}` : null;

  const save = async () => {
    if (!client || !draft) return;
    setSaving(true);
    try {
      await client.saveDashboardConfig(urlPath, draft);
      toast('Panel guardado', 'success');
      setConfig(draft);
      setDraft(null);
      if (startEditing) navigate(`/dashboards/${dashKey}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const setView = (next: LView) => setDraft((d) => (d ? { ...d, views: d.views.map((v, i) => (i === viewIndex ? next : v)) } : d));

  if (config === undefined) {
    return (
      <div className="grid h-64 place-items-center text-muted">
        <Spinner size={28} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/dashboards')} className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <Icon name="mdi:arrow-left" size={18} /> Paneles
      </button>

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto flex items-center gap-3 text-3xl font-semibold tracking-tight">
          <Icon name={meta?.icon || 'mdi:view-dashboard'} size={30} className="text-accent" />
          {title}
        </h1>
        {draft ? (
          <>
            <Button variant="ghost" onClick={() => { setDraft(null); if (startEditing) navigate(`/dashboards/${dashKey}`); }}>Cancelar</Button>
            <Button variant="primary" icon="mdi:content-save-outline" loading={saving} onClick={() => void save()}>Guardar panel</Button>
          </>
        ) : (
          <>
            {haLink && (
              <a href={haLink} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg">
                <Icon name="mdi:open-in-new" size={18} /> Abrir en Home Assistant
              </a>
            )}
            {config && !readOnly && (
              <Button icon="mdi:pencil-outline" onClick={() => setDraft(structuredClone(config))}>Editar</Button>
            )}
          </>
        )}
      </header>

      {readOnly && (
        <p className="flex items-center gap-2 rounded-2xl bg-surface-2 px-4 py-2.5 text-sm text-muted">
          <Icon name="mdi:file-code-outline" size={18} /> Este panel está definido en YAML: se puede ver pero no editar desde la interfaz.
        </p>
      )}
      {draft && (
        <p className="flex items-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm">
          <Icon name="mdi:pencil-ruler" size={18} className="text-accent" /> Modo edición: agregá, mové o quitá tarjetas. Los cambios se aplican al guardar.
        </p>
      )}

      {error ? (
        <EmptyState icon="mdi:alert-circle-outline" title="No se pudo cargar el panel">{error}</EmptyState>
      ) : !shown ? (
        <AutoGenerated
          onCreate={() => {
            const s = useHa.getState();
            setDraft(generateFromAreas('Casa', s));
          }}
        />
      ) : (
        <>
          <ViewTabs
            views={views}
            index={viewIndex}
            editing={!!draft}
            onSelect={setViewIndex}
            onAdd={() => {
              setDraft((d) => (d ? { ...d, views: [...d.views, newView('Nueva vista', d.views.map((v) => v.path ?? ''))] } : d));
              setViewIndex(views.length);
            }}
            onRename={(i, t) => setDraft((d) => (d ? { ...d, views: d.views.map((v, j) => (j === i ? { ...v, title: t } : v)) } : d))}
            onRemove={(i) => {
              setDraft((d) => (d ? { ...d, views: d.views.filter((_, j) => j !== i) } : d));
              setViewIndex(0);
            }}
          />
          {view ? (
            draft ? <ViewEditor view={view} onChange={setView} /> : <ViewRender view={view} />
          ) : (
            <EmptyState icon="mdi:view-dashboard-outline" title="Este panel no tiene vistas" action={!readOnly && <Button icon="mdi:plus" onClick={() => setDraft({ ...(config ?? { views: [] }), views: [newView('Inicio', [])] })}>Agregar una vista</Button>} />
          )}
        </>
      )}
    </div>
  );
}

function AutoGenerated({ onCreate }: { onCreate: () => void }) {
  return (
    <EmptyState
      icon="mdi:auto-fix"
      title="Home Assistant arma este panel solo"
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon="mdi:pencil-outline" onClick={onCreate}>Tomar el control y editarlo</Button>
          <Button variant="ghost" icon="mdi:home" onClick={() => navigate('/')}>Ver Inicio</Button>
        </div>
      }
    >
      El panel principal todavía no tiene una configuración propia: Home Assistant lo genera con todas tus entidades. Si lo editás, deja de generarse automáticamente.
    </EmptyState>
  );
}

function ViewTabs({ views, index, editing, onSelect, onAdd, onRename, onRemove }: { views: LView[]; index: number; editing: boolean; onSelect: (i: number) => void; onAdd: () => void; onRename: (i: number, t: string) => void; onRemove: (i: number) => void }) {
  if (views.length <= 1 && !editing) return null;
  return (
    <nav className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {views.map((v, i) => {
        const active = i === index;
        return editing && active ? (
          <span key={i} className="flex shrink-0 items-center gap-1 rounded-full bg-fg py-1 pl-3 pr-1 text-bg">
            {v.icon && <Icon name={v.icon} size={18} />}
            <input className="w-32 bg-transparent text-sm font-medium outline-none" value={v.title ?? ''} placeholder="Sin nombre" onChange={(e) => onRename(i, e.target.value)} aria-label="Nombre de la vista" />
            {views.length > 1 && (
              <button onClick={() => onRemove(i)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-bg/15" aria-label="Eliminar vista">
                <Icon name="mdi:close" size={16} />
              </button>
            )}
          </span>
        ) : (
          <button key={i} onClick={() => onSelect(i)} className={cx('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition', active ? 'bg-fg text-bg' : 'bg-surface text-muted ring-1 ring-line hover:text-fg')}>
            {v.icon && <Icon name={v.icon} size={18} />}
            {v.title || `Vista ${i + 1}`}
          </button>
        );
      })}
      {editing && (
        <button onClick={onAdd} className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-line px-3 py-2 text-sm text-accent hover:bg-surface-2">
          <Icon name="mdi:plus" size={16} /> Vista
        </button>
      )}
    </nav>
  );
}

// ---------- visualización ----------

function sectionGridCols(view: LView) {
  const max = view.max_columns ?? 4;
  return max >= 4 ? 'md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4' : max === 3 ? 'md:grid-cols-2 xl:grid-cols-3' : max === 2 ? 'md:grid-cols-2' : '';
}

function ViewRender({ view }: { view: LView }) {
  if (view.type === 'panel') {
    const first = (view.cards ?? [])[0];
    return first ? <LovelaceCard card={first} /> : <EmptyState icon="mdi:view-dashboard-outline" title="Vista vacía" />;
  }
  if (view.sections) {
    if (!view.sections.some((s) => s.cards?.length)) return <EmptyState icon="mdi:view-dashboard-outline" title="Vista vacía">Tocá "Editar" para agregar tarjetas.</EmptyState>;
    return (
      <div className={cx('grid items-start gap-6', sectionGridCols(view))}>
        {view.sections.map((s, i) => (
          <div key={i} className="space-y-3">
            {s.title && <h3 className="px-1 text-lg font-semibold">{s.title}</h3>}
            <div className="grid grid-cols-2 gap-3">
              {(s.cards ?? []).map((c, j) => (
                <div key={j} className={isSmallCard(c) ? 'col-span-1' : 'col-span-2'}>
                  <LovelaceCard card={c} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  const cards = view.cards ?? [];
  if (!cards.length) return <EmptyState icon="mdi:view-dashboard-outline" title="Vista vacía">Tocá "Editar" para agregar tarjetas.</EmptyState>;
  return (
    <div className="gap-4 md:columns-2 xl:columns-3">
      {cards.map((c, i) => (
        <div key={i} className="mb-4 break-inside-avoid">
          <LovelaceCard card={c} />
        </div>
      ))}
    </div>
  );
}

// ---------- edición ----------

function ViewEditor({ view, onChange }: { view: LView; onChange: (v: LView) => void }) {
  const { sections, implicit } = viewSections(view);
  const [editing, setEditing] = useState<{ section: number; card: number | null } | null>(null);

  const setSections = (next: LSection[]) => onChange(withSections(view, next, implicit));
  const setCards = (si: number, cards: LCard[]) => setSections(sections.map((s, i) => (i === si ? { ...s, cards } : s)));
  const moveCard = (si: number, ci: number, dir: -1 | 1) => {
    const cards = [...(sections[si].cards ?? [])];
    const j = ci + dir;
    if (j < 0 || j >= cards.length) return;
    [cards[ci], cards[j]] = [cards[j], cards[ci]];
    setCards(si, cards);
  };
  const moveSection = (si: number, dir: -1 | 1) => {
    const next = [...sections];
    const j = si + dir;
    if (j < 0 || j >= next.length) return;
    [next[si], next[j]] = [next[j], next[si]];
    setSections(next);
  };

  const current = editing && editing.card != null ? (sections[editing.section].cards ?? [])[editing.card] : null;

  return (
    <>
      <div className={cx('grid items-start gap-5', implicit ? '' : sectionGridCols(view))}>
        {sections.map((s, si) => {
          const cards = s.cards ?? [];
          return (
            <div key={si} className="space-y-3 rounded-3xl border-2 border-dashed border-line p-3">
              {!implicit && (
                <div className="flex items-center gap-1">
                  <span className="flex-1 px-1 text-xs font-semibold uppercase tracking-wide text-faint">Sección {si + 1}</span>
                  <IconButton icon="mdi:arrow-left" label="Mover sección antes" onClick={() => moveSection(si, -1)} className="h-8 w-8" disabled={si === 0} />
                  <IconButton icon="mdi:arrow-right" label="Mover sección después" onClick={() => moveSection(si, 1)} className="h-8 w-8" disabled={si === sections.length - 1} />
                  <IconButton icon="mdi:delete-outline" label="Eliminar sección" onClick={() => setSections(sections.filter((_, i) => i !== si))} className="h-8 w-8 hover:text-danger" />
                </div>
              )}
              <div className={cx('grid gap-3', implicit ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2')}>
                {cards.map((c, ci) => (
                  <div key={ci} className={cx('group relative', isSmallCard(c) ? 'col-span-1' : 'col-span-2')}>
                    <div className="pointer-events-none select-none opacity-90">
                      <LovelaceCard card={c} />
                    </div>
                    <div className="absolute inset-0 flex items-start justify-end gap-1 rounded-[22px] p-1.5 opacity-0 ring-accent/60 transition group-focus-within:opacity-100 group-hover:bg-bg/50 group-hover:opacity-100 group-hover:ring-2 [@media(hover:none)]:opacity-100">
                      {!isSmallCard(c) && <span className="mr-auto rounded-full bg-surface-3/90 px-2 py-0.5 text-[11px] text-muted backdrop-blur">{cardLabel(c)}</span>}
                      <ToolBtn icon="mdi:chevron-left" label="Mover antes" onClick={() => moveCard(si, ci, -1)} disabled={ci === 0} />
                      <ToolBtn icon="mdi:chevron-right" label="Mover después" onClick={() => moveCard(si, ci, 1)} disabled={ci === cards.length - 1} />
                      <ToolBtn icon="mdi:pencil" label="Editar tarjeta" onClick={() => setEditing({ section: si, card: ci })} />
                      <ToolBtn icon="mdi:delete" label="Quitar tarjeta" danger onClick={() => setCards(si, cards.filter((_, j) => j !== ci))} />
                    </div>
                  </div>
                ))}
                <button onClick={() => setEditing({ section: si, card: null })} className="col-span-2 flex h-14 items-center justify-center gap-2 rounded-[22px] border border-dashed border-accent/50 text-sm font-medium text-accent hover:bg-accent/8">
                  <Icon name="mdi:plus" size={20} /> Agregar tarjeta
                </button>
              </div>
            </div>
          );
        })}
        {!implicit && (
          <button onClick={() => setSections([...sections, newSection('Nueva sección')])} className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-line text-muted hover:border-accent/50 hover:text-accent">
            <Icon name="mdi:plus-box-multiple-outline" size={28} />
            Agregar sección
          </button>
        )}
      </div>

      {editing && (
        <CardEditor
          card={current}
          onClose={() => setEditing(null)}
          onSave={(newCards) => {
            const cards = [...(sections[editing.section].cards ?? [])];
            if (editing.card == null) cards.push(...newCards);
            else cards.splice(editing.card, 1, ...newCards);
            setCards(editing.section, cards);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function ToolBtn({ icon, label, onClick, disabled, danger }: { icon: string; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cx('grid h-8 w-8 place-items-center rounded-full bg-surface-3/90 text-fg shadow backdrop-blur transition disabled:opacity-30', danger ? 'hover:bg-danger hover:text-white' : 'hover:bg-accent hover:text-accent-fg')}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

