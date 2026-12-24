import { useEffect, useState, type CSSProperties } from 'react';
import { domainOf, entityIcon, entityName, iconSuggestions, isActive, stateIcon, tileColor } from '../ha/domains';
import { errorMessage } from '../ha/realClient';
import { canDelete, editorFor, type EntityRegistryEntry, type HassEntity } from '../ha/types';
import { navigate } from '../lib/router';
import { formatState, timeAgo } from '../lib/format';
import { areaIdOf, useHa, type SheetTab } from '../store';
import { AreaSelect } from './AreaSelect';
import { Controls } from './controls/Controls';
import { Icon } from './Icon';
import { IconPicker } from './IconPicker';
import { Button, cx, FieldLabel, IconButton, Segmented, Sheet } from './ui';

/** Detalle de una entidad: controles, ajustes (nombre, ícono, habitación) e información. */
export function EntitySheet() {
  const sheet = useHa((s) => s.sheet);
  const close = useHa((s) => s.closeEntity);
  const entity = useHa((s) => (s.sheet ? s.entities[s.sheet.entityId] : undefined));
  const reg = useHa((s) => (s.sheet ? s.registry[s.sheet.entityId] : undefined));
  const areaName = useHa((s) => {
    if (!s.sheet) return null;
    const id = areaIdOf(s.sheet.entityId, s.registry, s.devices);
    return id ? (s.areas.find((a) => a.area_id === id)?.name ?? null) : null;
  });
  const favorite = useHa((s) => !!s.sheet && s.favorites.includes(s.sheet.entityId));
  const toggleFavorite = useHa((s) => s.toggleFavorite);
  const [tab, setTab] = useState<SheetTab>('control');

  useEffect(() => {
    if (sheet) setTab(sheet.tab);
  }, [sheet]);

  // Si la entidad desaparece (p. ej. se eliminó), cerramos.
  useEffect(() => {
    if (sheet && !entity) {
      const t = setTimeout(close, 400);
      return () => clearTimeout(t);
    }
  }, [sheet, entity, close]);

  if (!sheet || !entity) return null;
  const name = entityName(entity, reg);
  const active = isActive(entity);

  return (
    <Sheet open onClose={close} label={name}>
      <header className="flex items-start gap-3 px-5 pb-4 pt-4" style={{ '--tile': tileColor(entity) } as CSSProperties}>
        <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-2xl transition', active ? 'bg-[var(--tile)] text-[#10131a]' : 'bg-surface-3 text-muted')}>
          <Icon name={entityIcon(entity, reg)} size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold leading-tight">{name}</h2>
          <p className="truncate text-sm text-muted">
            {[areaName, formatState(entity)].filter(Boolean).join(' · ')}
          </p>
        </div>
        {editorFor(reg) && (
          <IconButton
            icon="mdi:pencil-outline"
            label={editorFor(reg) === 'script' ? 'Editar pasos' : 'Editar dispositivos'}
            onClick={() => {
              navigate(`/create/${editorFor(reg)}/edit/${entity.entity_id}`);
              close();
            }}
          />
        )}
        <IconButton
          icon={favorite ? 'mdi:star' : 'mdi:star-outline'}
          label={favorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
          onClick={() => toggleFavorite(entity.entity_id)}
          className={favorite ? 'text-amber-400 hover:text-amber-300' : ''}
        />
        <IconButton icon="mdi:close" label="Cerrar" onClick={close} />
      </header>

      <div className="px-5">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'control', label: 'Control', icon: 'mdi:tune-variant' },
            { value: 'settings', label: 'Ajustes', icon: 'mdi:cog-outline' },
            { value: 'info', label: 'Info', icon: 'mdi:information-outline' },
          ]}
        />
      </div>

      <div className="overflow-y-auto px-5 pb-6 pt-5" style={{ '--tile': tileColor(entity) } as CSSProperties}>
        {tab === 'control' && <Controls entity={entity} />}
        {tab === 'settings' && <EntitySettings key={entity.entity_id} entity={entity} reg={reg} />}
        {tab === 'info' && <EntityInfo entity={entity} />}
      </div>
    </Sheet>
  );
}

function EntitySettings({ entity, reg }: { entity: HassEntity; reg?: EntityRegistryEntry }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const close = useHa((s) => s.closeEntity);
  const devices = useHa((s) => s.devices);
  const areas = useHa((s) => s.areas);
  const [name, setName] = useState(reg?.name ?? '');
  const [icon, setIcon] = useState<string | null>(reg?.icon ?? null);
  const [area, setArea] = useState<string | null>(reg?.area_id ?? null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!reg) {
    return (
      <div className="flex gap-3 rounded-2xl bg-surface-2 p-4 text-sm text-muted">
        <Icon name="mdi:information-outline" size={22} className="shrink-0 text-accent" />
        <p>
          Esta entidad no tiene un <b>ID único</b> (suele estar definida en YAML), así que Home Assistant no permite cambiarle el nombre, el ícono ni la
          habitación desde la interfaz. Podés agregarle <span className="font-mono">unique_id</span> en su configuración.
        </p>
      </div>
    );
  }

  const deviceArea = reg.device_id ? devices[reg.device_id]?.area_id : null;
  const deviceAreaName = deviceArea ? areas.find((a) => a.area_id === deviceArea)?.name : null;
  const dirty = (name.trim() || null) !== (reg.name ?? null) || icon !== (reg.icon ?? null) || area !== (reg.area_id ?? null);
  const originalName = reg.original_name || (entity.attributes.friendly_name as string) || entity.entity_id;

  const save = async () => {
    if (!client) return;
    setSaving(true);
    try {
      await client.updateEntity(entity.entity_id, { name: name.trim() || null, icon, area_id: area });
      toast('Cambios guardados', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!client) return;
    setDeleting(true);
    try {
      await client.deleteEntity(reg);
      toast(`"${entityName(entity, reg)}" eliminada`, 'success');
      close();
    } catch (e) {
      toast(errorMessage(e), 'error');
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <FieldLabel htmlFor="entity-name">Nombre</FieldLabel>
        <input id="entity-name" className="field" value={name} placeholder={originalName} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <FieldLabel>Ícono</FieldLabel>
        <IconPicker value={icon} onChange={setIcon} fallback={stateIcon(entity)} suggestions={iconSuggestions(domainOf(entity.entity_id))} />
      </div>
      <div>
        <FieldLabel help={deviceAreaName ? `Si no elegís ninguna, usa la del dispositivo (${deviceAreaName}).` : undefined}>Habitación</FieldLabel>
        <AreaSelect value={area} onChange={setArea} inheritedLabel={deviceAreaName ? `Del dispositivo (${deviceAreaName})` : undefined} />
      </div>

      <div className="sticky bottom-0 -mx-5 flex gap-2 bg-gradient-to-t from-surface via-surface to-transparent px-5 pt-4">
        <Button variant="primary" className="flex-1" disabled={!dirty} loading={saving} onClick={() => void save()} icon="mdi:content-save-outline">
          Guardar cambios
        </Button>
      </div>

      {canDelete(reg) && (
        <div className="rounded-2xl border border-danger/30 p-4">
          <p className="text-sm font-medium">Eliminar entidad</p>
          <p className="mb-3 text-xs text-muted">Se borra de Home Assistant. Las automatizaciones que la usen dejarán de funcionar.</p>
          {confirmDelete ? (
            <div className="flex gap-2">
              <Button variant="danger" loading={deleting} onClick={() => void remove()} icon="mdi:delete">
                Sí, eliminar
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button variant="danger" size="sm" icon="mdi:delete-outline" onClick={() => setConfirmDelete(true)}>
              Eliminar…
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function EntityInfo({ entity }: { entity: HassEntity }) {
  const toast = useHa((s) => s.toast);
  const attrs = Object.entries(entity.attributes).filter(([k, v]) => v != null && !['friendly_name', 'icon', 'entity_picture'].includes(k));
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    toast('Copiado al portapapeles');
  };
  return (
    <div className="space-y-4">
      <button onClick={() => copy(entity.entity_id)} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left">
        <span>
          <span className="block text-xs text-muted">ID de entidad</span>
          <span className="font-mono text-sm">{entity.entity_id}</span>
        </span>
        <Icon name="mdi:content-copy" size={18} className="text-muted" />
      </button>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <dt className="text-xs text-muted">Último cambio</dt>
          <dd>{timeAgo(entity.last_changed)}</dd>
        </div>
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <dt className="text-xs text-muted">Estado crudo</dt>
          <dd className="truncate font-mono">{entity.state}</dd>
        </div>
      </dl>
      {attrs.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-line">
          <p className="border-b border-line bg-surface-2 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-faint">Atributos</p>
          <dl className="divide-y divide-line text-sm">
            {attrs.map(([k, v]) => (
              <div key={k} className="flex gap-4 px-4 py-2">
                <dt className="w-2/5 shrink-0 truncate text-muted">{k}</dt>
                <dd className="min-w-0 flex-1 break-words font-mono text-xs leading-5">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
