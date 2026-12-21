import { useState } from 'react';
import { isNumericEntity } from '../../ha/automation';
import { CARD_KINDS, cardGridSize, EDITABLE_CARD_TYPES, rowsHeight, withTileTitle, type LCard } from '../../ha/lovelace';
import { EntityPicker } from '../EntityPicker';
import { Icon } from '../Icon';
import { IconPicker } from '../IconPicker';
import { Button, FieldLabel, IconButton, Segmented, Sheet } from '../ui';
import { LovelaceCard } from './LovelaceCard';
import { retargetTap, TapActionEditor, tapValid } from './TapActionEditor';
import { TileOptionsEditor } from './TileOptionsEditor';

/* eslint-disable @typescript-eslint/no-explicit-any */

const entityList = (card: LCard): string[] => ((card.entities as any[]) ?? []).map((e) => (typeof e === 'string' ? e : e?.entity)).filter(Boolean);

/**
 * Alta / edición de una tarjeta. Al agregar "Dispositivos" se crea una tarjeta por entidad elegida,
 * por eso onSave recibe una lista.
 */
export function CardEditor({ card, onSave, onClose }: { card: LCard | null; onSave: (cards: LCard[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<LCard | null>(card);
  const [multi, setMulti] = useState<string[]>([]);
  const isNew = !card;
  const set = (patch: Record<string, unknown>) => setDraft((d) => ({ ...(d as LCard), ...patch }));

  const valid = (() => {
    if (!draft) return false;
    switch (draft.type) {
      case 'tile':
        return isNew ? multi.length > 0 : !!draft.entity && tapValid(draft);
      case 'gauge':
        return !!draft.entity;
      case 'heading':
        return !!String(draft.heading ?? '').trim();
      case 'markdown':
        return !!String(draft.content ?? '').trim();
      case 'entities':
      case 'glance':
      case 'history-graph':
        return entityList(draft).length > 0;
      default:
        return true;
    }
  })();

  const save = () => {
    if (!draft || !valid) return;
    if (isNew && draft.type === 'tile') onSave(multi.map((id) => ({ type: 'tile', entity: id })));
    else onSave([draft]);
  };

  const toggleIn = (key: string, id: string) => {
    const cur = entityList(draft!);
    set({ [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  return (
    <Sheet open onClose={onClose} label="Tarjeta" size="lg">
      <header className="flex items-center gap-2 px-5 pb-3 pt-4">
        {draft && isNew && <IconButton icon="mdi:arrow-left" label="Volver" onClick={() => setDraft(null)} />}
        <h2 className="flex-1 text-lg font-semibold">{isNew ? 'Agregar tarjeta' : 'Editar tarjeta'}</h2>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </header>
      <div className="overflow-y-auto px-5 pb-5">
        {!draft ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {CARD_KINDS.map((k) => (
              <button
                key={k.type}
                onClick={() => setDraft(k.type === 'heading' ? { type: 'heading', heading: '' } : k.type === 'gauge' ? { type: 'gauge', entity: '', min: 0, max: 100 } : k.type === 'history-graph' ? { type: 'history-graph', entities: [], hours_to_show: 24 } : { type: k.type, entities: [] })}
                className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-left transition hover:border-accent/50 hover:bg-surface-3"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
                  <Icon name={k.icon} size={22} />
                </span>
                <span>
                  <span className="block font-medium">{k.title}</span>
                  <span className="block text-xs text-muted">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
        ) : !EDITABLE_CARD_TYPES.has(draft.type) ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              La tarjeta <span className="font-mono">{draft.type}</span> se edita desde Home Assistant. Acá podés moverla o quitarla; su configuración se conserva intacta.
            </p>
            <pre className="max-h-72 overflow-auto rounded-2xl bg-surface-2 p-4 font-mono text-xs">{JSON.stringify(draft, null, 2)}</pre>
          </div>
        ) : (
          <div className="space-y-5">
            {draft.type === 'tile' &&
              (isNew ? (
                <div>
                  <FieldLabel help={`${multi.length} elegida${multi.length === 1 ? '' : 's'}: se agrega una tarjeta por cada una. Después podés editar cada tarjeta para elegir qué hace al tocarla (por ejemplo, poner las luces de un color).`}>Dispositivos</FieldLabel>
                  <EntityPicker selected={multi} onToggle={(id) => setMulti((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))} />
                </div>
              ) : (
                <>
                  <div>
                    <FieldLabel>Entidad</FieldLabel>
                    <EntityPicker multiple={false} selected={[draft.entity]} onToggle={(id) => set({ entity: id, tap_action: retargetTap(draft, id) })} maxHeight="max-h-48" />
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Título dentro de la tarjeta (opcional)</span>
                    <input className="field" placeholder="Climatización" value={String(draft.grid_options?.title ?? '')} onChange={(e) => { const v = e.target.value; setDraft((d) => withTileTitle(d as LCard, v.trim() ? v : '')); }} />
                    <span className="mt-1 block text-xs text-faint">Se ve arriba, dentro de la tarjeta. Es propio de esta app: en Home Assistant no aparece.</span>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Nombre en esta tarjeta (opcional)</span>
                    <input className="field" value={draft.name ?? ''} onChange={(e) => set({ name: e.target.value || undefined })} />
                  </label>
                  <div>
                    <FieldLabel>Ícono en esta tarjeta</FieldLabel>
                    <IconPicker value={draft.icon ?? null} onChange={(icon) => set({ icon: icon ?? undefined })} />
                  </div>
                  <TileOptionsEditor card={draft} onChange={set} />
                  <TapActionEditor card={draft} onChange={(tap) => set({ tap_action: tap })} />
                </>
              ))}

            {(draft.type === 'entities' || draft.type === 'glance' || draft.type === 'history-graph') && (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Título (opcional)</span>
                  <input className="field" value={draft.title ?? ''} onChange={(e) => set({ title: e.target.value || undefined })} />
                </label>
                <div>
                  <FieldLabel help={draft.type === 'history-graph' ? 'Se muestran hasta 3 sensores numéricos.' : undefined}>Entidades</FieldLabel>
                  <EntityPicker selected={entityList(draft)} filter={draft.type === 'history-graph' ? isNumericEntity : undefined} onToggle={(id) => toggleIn('entities', id)} />
                </div>
                {draft.type === 'history-graph' && (
                  <Segmented
                    value={String(draft.hours_to_show ?? 24)}
                    onChange={(v) => set({ hours_to_show: Number(v) })}
                    options={[
                      { value: '6', label: '6 horas' },
                      { value: '24', label: '24 horas' },
                      { value: '72', label: '3 días' },
                    ]}
                  />
                )}
              </>
            )}

            {draft.type === 'heading' && (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Texto</span>
                  <input autoFocus className="field !text-lg" placeholder="Planta alta" value={draft.heading ?? ''} onChange={(e) => set({ heading: e.target.value })} />
                </label>
                <div>
                  <FieldLabel>Ícono (opcional)</FieldLabel>
                  <IconPicker value={draft.icon ?? null} onChange={(icon) => set({ icon: icon ?? undefined })} fallback="mdi:format-header-1" />
                </div>
              </>
            )}

            {draft.type === 'markdown' && (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Título (opcional)</span>
                  <input className="field" value={draft.title ?? ''} onChange={(e) => set({ title: e.target.value || undefined })} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Contenido</span>
                  <span className="mb-1.5 block text-xs text-muted">
                    Admite **negrita**, *cursiva*, # títulos, - listas y plantillas como {"{{ states('sensor.temperatura') }}"}.
                  </span>
                  <textarea rows={5} className="field resize-y font-mono !text-sm" value={draft.content ?? ''} onChange={(e) => set({ content: e.target.value })} />
                </label>
              </>
            )}

            {draft.type === 'gauge' && (
              <>
                <div>
                  <FieldLabel>Sensor</FieldLabel>
                  <EntityPicker multiple={false} selected={draft.entity ? [draft.entity] : []} filter={isNumericEntity} onToggle={(id) => set({ entity: id })} maxHeight="max-h-48" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <label>
                    <span className="mb-1 block text-sm font-medium">Mínimo</span>
                    <input type="number" className="field" value={draft.min ?? 0} onChange={(e) => set({ min: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-medium">Máximo</span>
                    <input type="number" className="field" value={draft.max ?? 100} onChange={(e) => set({ max: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-medium">Nombre</span>
                    <input className="field" value={draft.name ?? ''} onChange={(e) => set({ name: e.target.value || undefined })} />
                  </label>
                </div>
              </>
            )}

            {!(isNew && draft.type === 'tile') && valid && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Vista previa</p>
                <div style={previewStyle(draft)}>
                  <LovelaceCard card={draft} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {draft && (
        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          {EDITABLE_CARD_TYPES.has(draft.type) && (
            <Button variant="primary" icon="mdi:check" disabled={!valid} onClick={save}>
              {isNew ? 'Agregar' : 'Listo'}
            </Button>
          )}
        </footer>
      )}
    </Sheet>
  );
}

/** Tamaño aproximado que tendrá la tarjeta en una columna de panel (500px, grilla de 12). */
function previewStyle(card: LCard): React.CSSProperties | undefined {
  if (card.type !== 'tile') return undefined;
  const size = cardGridSize(card);
  const cols = size.columns === 'full' ? 12 : Math.min(12, size.columns);
  return { width: Math.round((cols / 12) * 500), maxWidth: '100%', height: size.rows === 'auto' ? undefined : rowsHeight(size.rows) };
}
