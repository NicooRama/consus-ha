import { useState } from 'react';
import { describeAction, type ActionItem, type Ctx } from '../ha/automation';
import { Block } from '../pages/AutomationEditor';
import { useHa } from '../store';
import { ItemEditor } from './automation/ItemEditor';

/** Pasos de un script: activar escenas, controlar dispositivos, esperar, avisar… en el orden de la lista. */
export function ScriptEditor({ value, onChange }: { value: ActionItem[]; onChange: (v: ActionItem[]) => void }) {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const [editing, setEditing] = useState<number | null | undefined>(undefined); // undefined = cerrado, null = nuevo
  const ctx: Ctx = { entities, registry };

  const save = (item: ActionItem) => {
    onChange(editing == null ? [...value, item] : value.map((a, i) => (i === editing ? item : a)));
    setEditing(undefined);
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <>
      <Block
        color="#34d399"
        icon="mdi:script-text-play-outline"
        title="Pasos"
        subtitle="Se hacen en este orden cada vez que lo ejecutás."
        empty="Agregá qué tiene que hacer: activar una escena, prender o apagar algo, esperar…"
        addLabel="Agregar paso"
        items={value}
        describe={(i) => describeAction(i as ActionItem, ctx)}
        numbered
        tried={false}
        onAdd={() => setEditing(null)}
        onEdit={(i) => setEditing(i)}
        onRemove={(i) => onChange(value.filter((_, j) => j !== i))}
        onMove={move}
      />
      {editing !== undefined && (
        <ItemEditor section="action" item={editing === null ? null : value[editing]} onClose={() => setEditing(undefined)} onSave={(item) => save(item as ActionItem)} />
      )}
    </>
  );
}
