import { useState } from 'react';
import type { Creatable } from '../../ha/creatables';
import { Configure, CreatableGrid } from '../../pages/Create';
import { IconButton, Sheet } from '../ui';

/** Crear una entidad (interruptor, escena, aire, sensor…) sin salir de la edición de un panel. */
export function CreateInPlace({ onClose, onCreated }: { onClose: () => void; onCreated: (entityId: string) => void }) {
  const [type, setType] = useState<Creatable | null>(null);
  return (
    <Sheet open onClose={onClose} label="Crear y agregar al panel" size="xl">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <h2 className="mr-auto text-lg font-semibold">Crear y agregar al panel</h2>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </div>
      <div className="overflow-y-auto p-5">
        {type ? (
          <Configure key={type.id} type={type} embedded onBack={() => setType(null)} onCreated={onCreated} />
        ) : (
          <div className="space-y-8">
            <p className="text-sm text-muted">Elegí qué crear. Cuando termines, se agrega como tarjeta a esta sección y seguís editando el panel.</p>
            <CreatableGrid compact onPick={setType} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
