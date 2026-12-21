import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cardGridSize, GRID_COLUMNS, ROW_GAP, rowsHeight, sectionsColumnLimit, type LCard, type LSection, type LView } from '../../ha/lovelace';

/** Medidas de la vista "sections" de Home Assistant. */
const COLUMN_MIN = 320;
const COLUMN_MAX = 500;
const COLUMN_GAP = 32;
const ROW_GAP_SECTIONS = 32;

/** Cuántas columnas entran en el ancho disponible (como hace HA), sin pasar de max_columns. */
function useColumnCount(maxColumns: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = Math.floor((width + COLUMN_GAP) / (COLUMN_MIN + COLUMN_GAP));
  return { ref, columns: Math.max(1, Math.min(maxColumns, fit || 1)) };
}

interface Props {
  view: LView;
  sections: LSection[];
  /** Contenido de cada tarjeta (por defecto, la tarjeta). Permite envolverla con controles de edición. */
  renderCard: (card: LCard, section: number, index: number) => ReactNode;
  /** Algo para mostrar arriba / al final de cada sección (modo edición). */
  sectionHeader?: (section: number) => ReactNode;
  sectionFooter?: (section: number) => ReactNode;
  /** Celda extra al final de la grilla (p. ej. "Agregar sección"). */
  trailing?: ReactNode;
  className?: string;
}

/**
 * Vista "sections" de Home Assistant: columnas de 320–500px (hasta max_columns), secciones que pueden
 * ocupar varias columnas (column_span) y, dentro de cada sección, una grilla de 12 columnas por
 * columna con filas de 56px donde cada tarjeta ocupa lo que dice su grid_options.
 */
export function SectionsView({ view, sections, renderCard, sectionHeader, sectionFooter, trailing, className }: Props) {
  const { ref, columns } = useColumnCount(sectionsColumnLimit(view, sections, !!trailing));
  return (
    <div ref={ref} className={className}>
      <div
        className="grid items-start"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, ${COLUMN_MAX}px))`,
          columnGap: COLUMN_GAP,
          rowGap: ROW_GAP_SECTIONS,
          justifyContent: 'center',
          gridAutoFlow: view.dense_section_placement ? 'row dense' : 'row',
        }}
      >
        {sections.map((s, si) => {
          const span = Math.max(1, Math.min(Number(s.column_span ?? 1), columns));
          const gridCols = GRID_COLUMNS * span;
          return (
            <section key={si} style={{ gridColumn: `span ${span}` }} className="min-w-0">
              {sectionHeader?.(si)}
              <div
                className="grid"
                style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`, gap: ROW_GAP, gridAutoFlow: 'row dense' }}
              >
                {s.title && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <h3 className="px-1 pt-1 text-base">{s.title}</h3>
                  </div>
                )}
                {(s.cards ?? []).map((card, ci) => {
                  const size = cardGridSize(card);
                  const cols = size.columns === 'full' ? gridCols : Math.max(1, Math.min(size.columns, gridCols));
                  const start = size.start ? Math.min(size.start, gridCols - cols + 1) : null;
                  const fixed = size.rows !== 'auto';
                  return (
                    <div
                      key={ci}
                      className="min-w-0"
                      style={{
                        gridColumn: start ? `${start} / span ${cols}` : `span ${cols}`,
                        gridRow: fixed ? `span ${size.rows}` : undefined,
                        height: fixed ? rowsHeight(size.rows as number) : undefined,
                      }}
                    >
                      {renderCard(card, si, ci)}
                    </div>
                  );
                })}
                {sectionFooter && <div style={{ gridColumn: '1 / -1' }}>{sectionFooter(si)}</div>}
              </div>
            </section>
          );
        })}
        {trailing}
      </div>
    </div>
  );
}
