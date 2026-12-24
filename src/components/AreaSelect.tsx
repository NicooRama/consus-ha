import { useState } from 'react';
import { errorMessage } from '../ha/realClient';
import { useHa } from '../store';
import { Icon } from './Icon';
import { Button, cx } from './ui';

/** Selector de habitación en forma de chips, con alta de habitación en línea. */
export function AreaSelect({ value, onChange, inheritedLabel }: { value: string | null; onChange: (id: string | null) => void; inheritedLabel?: string }) {
  const areas = useHa((s) => s.areas);
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!client || !name.trim()) return;
    setBusy(true);
    try {
      const area = await client.createArea(name.trim());
      onChange(area.area_id);
      setAdding(false);
      setName('');
      toast(`Habitación "${area.name}" creada`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const chip = (id: string | null, label: string, icon: string) => (
    <button
      key={id ?? '__none'}
      type="button"
      onClick={() => onChange(id)}
      className={cx(
        'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition',
        value === id ? 'border-accent bg-accent/15 text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg',
      )}
    >
      <Icon name={icon} size={16} />
      {label}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {chip(null, inheritedLabel ?? 'Sin habitación', 'mdi:home-off-outline')}
        {areas.map((a) => chip(a.area_id, a.name, a.icon || 'mdi:texture-box'))}
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-accent hover:bg-surface-2"
          >
            <Icon name="mdi:plus" size={16} /> Nueva
          </button>
        )}
      </div>
      {adding && (
        <div className="flex gap-2">
          <input
            autoFocus
            className="field"
            placeholder="Nombre de la habitación"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void create();
              }
              if (e.key === 'Escape') setAdding(false);
            }}
          />
          <Button type="button" variant="primary" loading={busy} onClick={() => void create()} disabled={!name.trim()}>
            Crear
          </Button>
          <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
            Cancelar
          </Button>
        </div>
      )}
    </div>
  );
}
