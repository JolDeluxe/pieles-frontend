import { useState, useRef, useEffect, useMemo, Fragment, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/icon';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils/cn';
import { calcularSemaforoListado } from '../utils/semaforo-listado';
import { usePermissions } from '@/shared/hooks/use-permissions';
import type {
  ListadoItem,
  EstadoFrenteMaterial,
  TipoFrenteMaterial,
  AreaProduccion,
  ListadosContadores,
} from '../types/listados.types';

export interface ListadoAccionesHandlers {
  onVerDetalle: (item: ListadoItem) => void;
  onEditar?: (item: ListadoItem) => void;
  onSeparar?: (item: ListadoItem) => void;
  onEntregar?: (item: ListadoItem) => void;
  onRetroceder?: (item: ListadoItem) => void;
  onSepararFrente?: (item: ListadoItem, tipoFrente: TipoFrenteMaterial) => void;
  onEntregarFrente?: (item: ListadoItem, tipoFrente: TipoFrenteMaterial) => void;
  onDescontarFrente?: (item: ListadoItem, tipoFrente: TipoFrenteMaterial) => void;
  onRetrocederFrente?: (item: ListadoItem, tipoFrente: TipoFrenteMaterial) => void;
  onCancelar?: (item: ListadoItem) => void;
  mutatingRows?: Record<number, string | null>;
  canSeparar?: boolean;
  canEntregar?: boolean;
  canDescontar?: boolean;
  canEditar?: boolean;
  canRetroceder?: boolean;
  canCancelar?: boolean;
}

interface ListadosParalelaTableProps {
  botaItems: ListadoItem[];
  accesoriosItems: ListadoItem[];
  formatFecha: (fecha: string) => string;
  isLoading?: boolean;
  acciones?: ListadoAccionesHandlers;
  page?: number;
  limit?: number;
  emptyMessage?: string;
  highlightedListadoId?: number | number[] | null;
  entregandoListadoId?: number | number[] | null;
  entregandoFrente?: TipoFrenteMaterial | null;
  descontandoListadoId?: number | number[] | null;
  descontandoFrente?: TipoFrenteMaterial | null;
  frentesPermitidos?: TipoFrenteMaterial[] | null;
  isBotaDisabled?: boolean;
  isAccesoriosDisabled?: boolean;
  allowSelection?: boolean;
  isItemOperable?: (item: ListadoItem) => boolean;
  selectedBotaIds?: number[];
  selectedAccesoriosIds?: number[];
  onToggleSelectBota?: (id: number) => void;
  onToggleSelectAccesorios?: (id: number) => void;
  hideActions?: boolean;
  headerRight?: ReactNode;
  disableSemaforo?: boolean;
  showDescontadoInLegend?: boolean;
  showPorcentajes?: boolean;
  compact?: boolean;
  contadores?: ListadosContadores | null;
  contadoresLoading?: boolean;
  contadoresError?: string | null;
  pagination?: {
    currentPage: number;
    totalPages: number;
    totalItems?: number;
    itemsPerPage?: number;
    onPageChange: (page: number) => void;
  };
}

function ContadorAreaHeader({
  area,
  label,
  tone,
  contadores,
}: {
  area: AreaProduccion;
  label: string;
  tone: 'primary' | 'secondary';
  contadores: ListadosContadores;
}) {
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-1">
      <span className={cn(
        'font-black tracking-widest uppercase',
        tone === 'primary' ? 'text-brand-primary' : 'text-brand-secondary',
        'text-xs sm:text-sm',
      )}>
        {label}
      </span>
      {(() => {
        const bucket = contadores.porArea[area];
        const todosEnRojo = bucket.total > 0 && bucket.rojo === bucket.total;
        return (
          <div className="flex items-center gap-3">
            <span className={cn("text-[11px] font-black uppercase tracking-wide sm:text-xs", todosEnRojo ? "text-danger" : "text-text-secondary")}>TOTAL <span className={cn("tabular-nums", todosEnRojo ? "text-danger" : "text-text-primary")}>{bucket.total}</span></span>
            {!todosEnRojo && <span className="text-[11px] font-black tabular-nums text-danger sm:text-xs" title={`${bucket.rojo} listados en rojo`}>{bucket.rojo}</span>}
          </div>
        );
      })()}
    </div>
  );
}

function calcularMetricasContadores(total: number, rojo: number) {
  const safeTotal = Math.max(0, total);
  const safeRojo = Math.min(safeTotal, Math.max(0, rojo));
  const enTiempo = safeTotal - safeRojo;
  const porcentajeFaltante = safeTotal > 0 ? ((safeRojo / safeTotal) * 100).toFixed(2) : '0.00';
  const porcentajeEfectividad = safeTotal > 0 ? ((enTiempo / safeTotal) * 100).toFixed(2) : '0.00';
  const todosEnRojo = safeTotal > 0 && safeRojo === safeTotal;
  return {
    safeTotal,
    safeRojo,
    enTiempo,
    porcentajeFaltante,
    porcentajeEfectividad,
    todosEnRojo,
  };
}

function ResumenContadores({
  contadores,
  showPorcentajes = false,
}: {
  contadores: ListadosContadores;
  showPorcentajes?: boolean;
}) {
  const {
    safeTotal,
    safeRojo,
    porcentajeFaltante,
    porcentajeEfectividad,
    todosEnRojo,
  } = calcularMetricasContadores(contadores.general.total, contadores.general.rojo);

  return (
    <section aria-label="Total de listados" className="flex flex-wrap items-baseline gap-x-6 sm:gap-x-8 gap-y-2 px-1 py-1.5">
      <div className="flex items-baseline gap-3 sm:gap-4">
        <span className={cn("text-2xl sm:text-3xl lg:text-[35px] font-black tracking-wide uppercase leading-none", todosEnRojo ? "text-danger" : "text-text-primary")}>
          TOTAL <span className="tabular-nums">{safeTotal}</span>
        </span>
        {(showPorcentajes || !todosEnRojo) && (
          <span className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-danger leading-none" title={`${safeRojo} listados fuera de tiempo`}>
            {safeRojo}
          </span>
        )}
      </div>
      {showPorcentajes && (
        <div className="flex flex-wrap items-baseline gap-x-5 sm:gap-x-6 gap-y-1.5 border-l-2 border-border/80 pl-5 sm:pl-6">
          <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-danger leading-none">{porcentajeFaltante}%</span>
            <span className="text-base sm:text-lg lg:text-xl font-bold text-text-secondary">Faltante</span>
          </span>
          <span className="text-xl sm:text-2xl font-bold text-text-muted/40 hidden sm:inline">·</span>
          <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-emerald-600 dark:text-emerald-400 leading-none">{porcentajeEfectividad}%</span>
            <span className="text-base sm:text-lg lg:text-xl font-bold text-text-secondary">Efectividad de avance</span>
          </span>
        </div>
      )}
    </section>
  );
}

/**
 * Renderiza el progreso de cada programa / frente:
 * - PENDIENTE  → ⋯ (Pendiente)
 * - SEPARADO   → ✔️ Naranja (Entrega Afectada)
 * - ENTREGADO  → ✔️ Naranja + ✔️ Verde (Entrega Afectada + Regreso de Material)
 * - DESCONTADO → ✔️ Naranja + ✔️ Verde + 2 palomitas moradas (Descontado en Sistema)
 * - Sin frente → —
 */
function IndicadorProgresoFrente({
  estado,
  label,
  isCancelado,
  compact = false,
}: {
  estado?: EstadoFrenteMaterial;
  label?: string;
  isCancelado?: boolean;
  compact?: boolean;
}): ReactNode {
  if (isCancelado || (estado as string) === 'CANCELADO') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        title={`${label ? `${label}: ` : ''}Cancelado`}
      >
        <Icon name="close" size={compact ? '13px' : '16px'} weight={700} className="text-danger shrink-0" />
      </span>
    );
  }

  if (!estado) {
    return (
      <span className="text-text-muted/30 text-xs select-none font-bold" title="No aplica para este programa">
        —
      </span>
    );
  }

  if (estado === 'DESCONTADO') {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center select-none",
          compact ? "gap-1" : "gap-1.5"
        )}
        title={`${label ? `${label}: ` : ''}Entrega Afectada + Regreso de Material + Descontado de Sistema`}
      >
        <Icon name="check" size={compact ? '13px' : '16px'} weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size={compact ? '13px' : '16px'} weight={800} className="text-emerald-600 shrink-0" />
        <Icon name="done_all" size={compact ? '14px' : '18px'} weight={800} className="text-purple-600 shrink-0" />
      </span>
    );
  }

  if (estado === 'ENTREGADO') {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center select-none",
          compact ? "gap-1" : "gap-1.5"
        )}
        title={`${label ? `${label}: ` : ''}Entrega Afectada + Regreso de Material`}
      >
        <Icon name="check" size={compact ? '13px' : '16px'} weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size={compact ? '13px' : '16px'} weight={800} className="text-emerald-600 shrink-0" />
      </span>
    );
  }

  if (estado === 'SEPARADO') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        title={`${label ? `${label}: ` : ''}Entrega Afectada`}
      >
        <Icon name="check" size={compact ? '13px' : '16px'} weight={800} className="text-orange-500 shrink-0" />
      </span>
    );
  }

  // PENDIENTE
  return (
    <span
      className="inline-flex items-center justify-center select-none"
      title={`${label ? `${label}: ` : ''}Pendiente`}
    >
      <Icon name="more_horiz" size={compact ? '14px' : '18px'} className="text-text-muted/70 shrink-0" />
    </span>
  );
}

/**
 * Menú contextual compacto para acciones operativas por fila.
 */
function MenuAccionesFila({
  row,
  acciones,
}: {
  row: ListadoItem;
  acciones?: ListadoAccionesHandlers;
  frentesPermitidos?: TipoFrenteMaterial[] | null;
}): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const { rol } = usePermissions();
  const isFechaBloqueadaAuditor = rol === 'AUDITOR' && Boolean(row.fechaRequeridaBloqueada);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  const updateMenuPosition = () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const menuWidth = 224; // w-56 (224px)
      const menuHeight = 240; // aprox altura con varias opciones

      let left = rect.right - menuWidth;
      if (left < 10) left = 10;
      if (left + menuWidth > window.innerWidth - 10) {
        left = window.innerWidth - menuWidth - 10;
      }

      let top = rect.bottom + 4;
      if (top + menuHeight > window.innerHeight && rect.top - menuHeight > 0) {
        top = rect.top - menuHeight - 4;
      }

      setMenuPos({ top, left });
    }
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleScrollOrResize() {
      if (isOpen) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      updateMenuPosition();
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen]);

  if (!acciones) return null;

  const rowMutating = acciones.mutatingRows?.[row.id];
  if (rowMutating) {
    return (
      <div className="flex items-center justify-center w-7 h-7">
        <div className="w-3.5 h-3.5 border-2 border-brand-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const estadoPrograma = row.estado === 'DESCONTADO' || row.frentes?.every(f => f.estado === 'DESCONTADO')
    ? 'DESCONTADO'
    : row.estado === 'ENTREGADO_A_PRODUCCION' || row.frentes?.some(f => f.estado === 'ENTREGADO')
    ? 'ENTREGADO'
    : row.estado === 'SEPARADO' || row.frentes?.some(f => f.estado === 'SEPARADO')
    ? 'SEPARADO'
    : 'PENDIENTE';

  return (
    <div className="relative inline-block text-left">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          if (!isOpen) {
            updateMenuPosition();
          }
          setIsOpen(!isOpen);
        }}
        className="w-5 h-5 sm:w-6 sm:h-6 2xl:w-7 2xl:h-7 mx-auto flex items-center justify-center rounded-md text-text-secondary hover:text-text-primary hover:bg-cuadra-arena/60 transition-colors cursor-pointer"
        title="Opciones del programa"
      >
        <Icon name="more_vert" size="14px" />
      </button>

      {isOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
            }}
            className="w-56 rounded-xl bg-app-surface border border-border shadow-xl p-1.5 z-[9999] text-xs space-y-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                acciones.onVerDetalle(row);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-text-primary hover:bg-cuadra-arena/40 text-left transition-colors cursor-pointer"
            >
              <Icon name="visibility" size="xs" className="text-text-muted" />
              <span>Ver detalles</span>
            </button>

            {/* Editar programa: Disponible siempre que el usuario tenga permiso, no esté cancelado y no esté bloqueado para auditor */}
            {acciones.canEditar &&
              acciones.onEditar &&
              row.estado !== 'CANCELADO' &&
              !isFechaBloqueadaAuditor && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    acciones.onEditar!(row);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-text-primary hover:bg-cuadra-arena/40 text-left transition-colors cursor-pointer"
                >
                  <Icon name="edit" size="xs" className="text-text-muted" />
                  <span>Editar programa</span>
                </button>
              )}
            {acciones.canEditar &&
              row.estado !== 'CANCELADO' &&
              isFechaBloqueadaAuditor && (
                <div
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-text-muted text-left cursor-not-allowed select-none"
                  title="Ya no se podrá realizar el cambio de fecha."
                >
                  <Icon name="lock" size="xs" />
                  <span>Fecha bloqueada</span>
                </div>
              )}

            {/* Paso 1: Entrega Afectada (cuando está PENDIENTE) */}
            {acciones.canSeparar &&
              (acciones.onSeparar || acciones.onSepararFrente) &&
              estadoPrograma === 'PENDIENTE' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (acciones.onSeparar) {
                      acciones.onSeparar(row);
                    } else if (acciones.onSepararFrente) {
                      acciones.onSepararFrente(row, 'DIRECTOS');
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-orange-700 font-semibold hover:bg-orange-500/10 text-left transition-colors cursor-pointer text-[13px] rounded-md"
                >
                  <Icon name="check" size="sm" weight={800} className="text-orange-500" />
                  <span>Entrega Afectada</span>
                </button>
              )}

            {/* Paso 2: Regreso de Material (cuando está en SEPARADO / Entrega Afectada) */}
            {acciones.canEntregar &&
              (acciones.onEntregar || acciones.onEntregarFrente) &&
              estadoPrograma === 'SEPARADO' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (acciones.onEntregar) {
                      acciones.onEntregar(row);
                    } else if (acciones.onEntregarFrente) {
                      acciones.onEntregarFrente(row, 'DIRECTOS');
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-emerald-700 font-semibold hover:bg-emerald-500/10 text-left transition-colors cursor-pointer text-[13px] rounded-md"
                >
                  <Icon name="check" size="sm" weight={800} className="text-emerald-600" />
                  <span>Regreso de Material</span>
                </button>
              )}

            {/* Paso 3: Descontar de Sistema (cuando está en ENTREGADO / Regreso de Material) */}
            {acciones.canDescontar &&
              acciones.onDescontarFrente &&
              estadoPrograma === 'ENTREGADO' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    acciones.onDescontarFrente!(row, 'DIRECTOS');
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-purple-700 font-semibold hover:bg-purple-500/10 text-left transition-colors cursor-pointer text-[13px] rounded-md"
                >
                  <Icon name="done_all" size="sm" weight={800} className="text-purple-600" />
                  <span>Descontar en Sistema</span>
                </button>
              )}

            {/* Retroceder estado del programa */}
            {(rol === 'ADMIN' || rol === 'SUPER_ADMIN') &&
              acciones.canRetroceder &&
              (acciones.onRetroceder || acciones.onRetrocederFrente) &&
              (estadoPrograma === 'SEPARADO' || estadoPrograma === 'ENTREGADO') && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (acciones.onRetroceder) {
                      acciones.onRetroceder(row);
                    } else if (acciones.onRetrocederFrente) {
                      acciones.onRetrocederFrente(row, 'DIRECTOS');
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-warning-text hover:bg-warning-subtle text-left transition-colors cursor-pointer border-t border-border/50"
                >
                  <Icon name="undo" size="xs" />
                  <span>Retroceder estado</span>
                </button>
              )}

            {/* Cancelar programa */}
            {acciones.canCancelar &&
              acciones.onCancelar &&
              row.estado !== 'CANCELADO' &&
              row.estado !== 'DESCONTADO' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    acciones.onCancelar!(row);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-danger hover:bg-danger/10 text-left transition-colors cursor-pointer border-t border-border/50"
                >
                  <Icon name="block" size="xs" />
                  <span>Cancelar programa</span>
                </button>
              )}
          </div>,
          document.body,
        )}
    </div>
  );
}

/**
 * Tablero Operativo de Pendientes: Dos tablas HTML separadas e independientes (BOTA y ACCESORIOS)
 * dispuestas en paralelo (Side-by-Side).
 *
 * Cada tabla mide exactamente su cantidad de filas naturales, sin filas ni celdas vacías artificiales.
 *
 * Columnas BOTA:
 * LINEA / MAQ | LISTA | FECHA | DIR | IND | [Acciones]
 *
 * Columnas ACCESORIOS:
 * LINEA / MAQ | LISTA | FECHA | DIR | IND | BOL | [Acciones]
 */
function renderColGroup(withSelection: boolean, hideActions: boolean = false) {
  if (hideActions) {
    if (!withSelection) {
      return (
        <colgroup>
          <col className="w-[30%]" />
          <col className="w-[34%]" />
          <col className="w-[22%]" />
          <col className="w-[14%]" />
        </colgroup>
      );
    }
    return (
      <colgroup>
        <col className="w-[6%]" />
        <col className="w-[28%]" />
        <col className="w-[32%]" />
        <col className="w-[20%]" />
        <col className="w-[14%]" />
      </colgroup>
    );
  }

  if (!withSelection) {
    return (
      <colgroup>
        <col className="w-[26%]" />
        <col className="w-[32%]" />
        <col className="w-[20%]" />
        <col className="w-[14%]" />
        <col className="w-[8%]" />
      </colgroup>
    );
  }

  return (
    <colgroup>
      <col className="w-[6%]" />
      <col className="w-[24%]" />
      <col className="w-[30%]" />
      <col className="w-[18%]" />
      <col className="w-[14%]" />
      <col className="w-[8%]" />
    </colgroup>
  );
}

export function ListadosPendientesParalelaTable({
  botaItems,
  accesoriosItems,
  formatFecha,
  isLoading,
  acciones,
  emptyMessage = 'Sin listados pendientes',
  highlightedListadoId,
  entregandoListadoId,
  entregandoFrente: _entregandoFrente,
  descontandoListadoId,
  descontandoFrente: _descontandoFrente,
  frentesPermitidos: _frentesPermitidos,
  isBotaDisabled = false,
  isAccesoriosDisabled = false,
  allowSelection = false,
  isItemOperable,
  selectedBotaIds = [],
  selectedAccesoriosIds = [],
  onToggleSelectBota,
  onToggleSelectAccesorios,
  hideActions = false,
  headerRight,
  disableSemaforo = false,
  showDescontadoInLegend = false,
  showPorcentajes = false,
  compact = false,
  contadores = null,
  contadoresLoading = false,
  contadoresError = null,
  pagination,
}: ListadosParalelaTableProps): ReactNode {
  // Ordenamiento independiente por Orden de Línea, Fecha Requerida y Número de Listado
  const sortedBota = useMemo(() => {
    return [...botaItems].sort((a, b) => {
      const ordA = a.lineaProduccion.orden ?? 9999;
      const ordB = b.lineaProduccion.orden ?? 9999;
      if (ordA !== ordB) return ordA - ordB;
      const lineaComp = a.lineaProduccion.nombre.localeCompare(b.lineaProduccion.nombre);
      if (lineaComp !== 0) return lineaComp;
      return a.fechaRequerida.localeCompare(b.fechaRequerida) || a.numeroListado.localeCompare(b.numeroListado);
    });
  }, [botaItems]);

  const sortedAccesorios = useMemo(() => {
    return [...accesoriosItems].sort((a, b) => {
      const ordA = a.lineaProduccion.orden ?? 9999;
      const ordB = b.lineaProduccion.orden ?? 9999;
      if (ordA !== ordB) return ordA - ordB;
      const lineaComp = a.lineaProduccion.nombre.localeCompare(b.lineaProduccion.nombre);
      if (lineaComp !== 0) return lineaComp;
      return a.fechaRequerida.localeCompare(b.fechaRequerida) || a.numeroListado.localeCompare(b.numeroListado);
    });
  }, [accesoriosItems]);

  const contadoresSummary = contadores
    ? <ResumenContadores contadores={contadores} showPorcentajes={showPorcentajes} />
    : contadoresLoading
      ? <p className="rounded-lg border border-border/70 bg-app-surface/80 px-3 py-2 text-xs text-text-muted">Calculando totales de la vista…</p>
      : contadoresError
        ? <p role="alert" className="rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger">No se pudieron cargar los contadores: {contadoresError}</p>
        : null;

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // En pantallas pequeñas donde la tabla desborda con scroll horizontal, si el usuario
  // solo puede operar el lado derecho (ACCESORIOS), posicionamos el scroll en el extremo derecho por default.
  useEffect(() => {
    if (isBotaDisabled && !isAccesoriosDisabled && !isLoading) {
      const container = scrollContainerRef.current;
      if (!container) return;

      const scrollToRight = () => {
        if (container) {
          container.scrollLeft = container.scrollWidth;
        }
      };

      scrollToRight();
      const rafId = requestAnimationFrame(scrollToRight);
      const timeoutId = setTimeout(scrollToRight, 120);

      const handleResize = () => {
        scrollToRight();
      };
      window.addEventListener('resize', handleResize);

      return () => {
        cancelAnimationFrame(rafId);
        clearTimeout(timeoutId);
        window.removeEventListener('resize', handleResize);
      };
    }
  }, [isBotaDisabled, isAccesoriosDisabled, isLoading, pagination?.currentPage, sortedAccesorios.length]);

  if (isLoading) {
    return (
      <div className="w-full space-y-4">
        {/* Barra superior skeleton */}
        <div className="py-2 px-3 bg-app-surface/90 border border-border/80 rounded-lg flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-32 hidden sm:block" />
            <Skeleton className="h-4 w-36 hidden md:block" />
            <Skeleton className="h-4 w-36 hidden lg:block" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>

        {/* Tablero paralelo skeleton */}
        <div className="bg-app-surface border border-border rounded-xl shadow-2xs overflow-hidden w-full">
          <div className="w-full grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
            {/* Lado Bota */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-center pb-2 border-b border-border">
                <Skeleton className="h-6 w-24" />
              </div>
              <div className="space-y-2.5 pt-1">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={`sk-bota-${i}`} className="flex items-center justify-between gap-3 py-2 px-2 border-b border-border/40">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-4 w-20" />
                    <div className="flex items-center gap-1">
                      <Skeleton className="h-6 w-6 rounded-full" />
                      <Skeleton className="h-6 w-6 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Lado Accesorios */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-center pb-2 border-b border-border">
                <Skeleton className="h-6 w-32" />
              </div>
              <div className="space-y-2.5 pt-1">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={`sk-acc-${i}`} className="flex items-center justify-between gap-3 py-2 px-2 border-b border-border/40">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-4 w-20" />
                    <div className="flex items-center gap-1">
                      <Skeleton className="h-6 w-6 rounded-full" />
                      <Skeleton className="h-6 w-6 rounded-full" />
                      <Skeleton className="h-6 w-6 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (sortedBota.length === 0 && sortedAccesorios.length === 0) {
    return (
      <div className="w-full space-y-3">
        {contadoresSummary}
        {contadores && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-app-surface px-3 py-2"><ContadorAreaHeader area="BOTA" label="BOTA" tone="primary" contadores={contadores} /></div>
            <div className="rounded-lg border border-border bg-app-surface px-3 py-2"><ContadorAreaHeader area="ACCESORIOS" label="ACCESORIOS" tone="secondary" contadores={contadores} /></div>
          </div>
        )}
        <div className="flex flex-col items-center justify-center py-16 bg-app-surface rounded-xl border border-border text-center px-4 gap-2.5">
          <div className="w-12 h-12 rounded-full bg-app-surface-muted border border-border flex items-center justify-center text-text-muted">
            <Icon name="inbox" size="md" />
          </div>
          <p className="text-sm font-medium text-text-secondary">{emptyMessage}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("w-full", compact ? "space-y-1.5" : "space-y-4")}>
      {showPorcentajes && (
        <section
          aria-label="Total general y porcentajes de listados"
          className="flex flex-wrap items-baseline gap-x-6 sm:gap-x-8 gap-y-2 px-1 py-1.5"
        >
          {contadores ? (() => {
            const {
              safeTotal,
              safeRojo,
              porcentajeFaltante,
              porcentajeEfectividad,
              todosEnRojo,
            } = calcularMetricasContadores(contadores.general.total, contadores.general.rojo);
            return (
              <>
                <div className="flex items-baseline gap-3 sm:gap-4">
                  <span className={cn(
                    "text-2xl sm:text-3xl lg:text-[35px] font-black tracking-wide uppercase leading-none",
                    todosEnRojo ? "text-danger" : "text-text-primary"
                  )}>
                    TOTAL <span className="tabular-nums">{safeTotal}</span>
                  </span>
                  <span
                    className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-danger leading-none"
                    title={`${safeRojo} programas fuera de tiempo`}
                  >
                    {safeRojo}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-5 sm:gap-x-6 gap-y-1.5 border-l-2 border-border/80 pl-5 sm:pl-6">
                  <span
                    className="inline-flex items-baseline gap-2 whitespace-nowrap"
                    title={`${safeRojo} de ${safeTotal} programas fuera de tiempo`}
                  >
                    <span className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-danger leading-none">
                      {porcentajeFaltante}%
                    </span>
                    <span className="text-base sm:text-lg lg:text-xl font-bold text-text-secondary">
                      Faltante
                    </span>
                  </span>
                  <span className="text-xl sm:text-2xl font-bold text-text-muted/40 hidden sm:inline">·</span>
                  <span
                    className="inline-flex items-baseline gap-2 whitespace-nowrap"
                    title={`${safeTotal - safeRojo} de ${safeTotal} programas en tiempo`}
                  >
                    <span className="text-2xl sm:text-3xl lg:text-[35px] font-black tabular-nums text-emerald-600 dark:text-emerald-400 leading-none">
                      {porcentajeEfectividad}%
                    </span>
                    <span className="text-base sm:text-lg lg:text-xl font-bold text-text-secondary">
                      Efectividad de avance
                    </span>
                  </span>
                </div>
              </>
            );
          })() : contadoresLoading ? (
            <span className="text-sm text-text-muted">Calculando totales y porcentajes…</span>
          ) : contadoresError ? (
            <span role="alert" className="text-sm text-danger">No se pudieron cargar los contadores</span>
          ) : null}
        </section>
      )}

      {/* ─── Barra Superior de Leyenda de Progreso (Discreta y compacta) ────────── */}
      <div className={cn(
        "bg-app-surface/90 border border-border/80 rounded-lg shadow-2xs flex items-center justify-between text-text-muted gap-2 flex-wrap",
        compact ? "py-1 px-2.5 text-[11px]" : "py-1.5 px-3 text-xs gap-3"
      )}>
        <div className={cn("flex items-center flex-wrap", compact ? "gap-2.5 sm:gap-4" : "gap-3 sm:gap-5")}>
          {!showPorcentajes && contadores && (
            <span className="mr-1 inline-flex items-center gap-2 border-r border-border pr-3" aria-label="Total general de listados">
              {contadores.general.total > 0 && contadores.general.rojo === contadores.general.total ? (
                <span className="text-[11px] font-black tracking-wide text-danger sm:text-xs">TOTAL <span className="tabular-nums">{contadores.general.total}</span></span>
              ) : (
                <><span className="text-[11px] font-black tracking-wide text-text-primary sm:text-xs">TOTAL <span className="tabular-nums">{contadores.general.total}</span></span><span className="text-[11px] font-black tabular-nums text-danger sm:text-xs" title={`${contadores.general.rojo} listados en rojo`}>{contadores.general.rojo}</span></>
              )}
            </span>
          )}
          {!showPorcentajes && !contadores && contadoresLoading && <span className="text-text-muted">Calculando total…</span>}
          {!showPorcentajes && !contadores && contadoresError && <span role="alert" className="text-danger">No se pudo cargar el total</span>}
          <span className="flex items-center gap-1 font-medium">
            <Icon name="more_horiz" size={compact ? "14px" : "18px"} className="text-text-muted/70 shrink-0" />
            <span className="text-text-secondary font-semibold">Pendiente</span>
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Icon name="check" size={compact ? "13px" : "16px"} weight={800} className="text-orange-500 shrink-0" />
            <span className="text-text-secondary font-semibold">Entrega Afectada</span>
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Icon name="check" size={compact ? "13px" : "16px"} weight={800} className="text-emerald-600 shrink-0" />
            <span className="text-text-secondary font-semibold">Regreso de Material</span>
          </span>
          {showDescontadoInLegend && (
            <span className="flex items-center gap-1 font-medium">
              <Icon name="done_all" size={compact ? "14px" : "18px"} weight={800} className="text-purple-600 shrink-0" />
              <span className="text-text-secondary font-semibold">Descontado de Sistema</span>
            </span>
          )}
        </div>
        {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
      </div>

      {/* ─── Tabla Unificada Fluida (BOTA a la Izquierda | ACCESORIOS a la Derecha) ──── */}
      <div className="bg-app-surface border border-border rounded-xl shadow-2xs overflow-hidden w-full">
        <div ref={scrollContainerRef} className="overflow-x-auto w-full custom-scrollbar">
          <div className={cn("w-full grid grid-cols-2 divide-x divide-border items-stretch", compact ? "min-w-[880px]" : "min-w-[1040px]")}>
            {/* ================================================================= */}
            {/* LADO IZQUIERDO: BOTA                                              */}
            {/* ================================================================= */}
            <div className={`flex flex-col min-w-0 bg-app-surface transition-all ${
              isBotaDisabled ? 'opacity-35 pointer-events-none select-none grayscale-[0.6]' : ''
            }`}>
              {/* Encabezado BOTA centrado */}
              <div className={cn(
                "px-3 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center",
                compact ? "py-1" : "py-2.5 sm:py-3.5"
              )}>
                {contadores
                  ? <ContadorAreaHeader area="BOTA" label="BOTA" tone="primary" contadores={contadores} />
                  : <span className={cn("font-black text-brand-primary tracking-widest uppercase", compact ? "text-xs sm:text-sm" : "text-sm sm:text-base md:text-lg")}>BOTA</span>}
              </div>

              <table className="w-full table-fixed border-collapse text-left bg-app-surface">
                {renderColGroup(allowSelection, hideActions)}
                <thead>
                  <tr className={cn(
                    "border-b border-border bg-app-surface text-text-secondary font-bold uppercase tracking-wider",
                    compact ? "text-[10px] sm:text-[11px]" : "text-xs sm:text-sm"
                  )}>
                    {allowSelection && (
                      <th className={cn("px-1 text-center", compact ? "py-1" : "py-2.5 sm:py-3")} aria-label="Selección de listados"></th>
                    )}
                    <th className={cn("px-2 whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>LINEA / MAQ</th>
                    <th className={cn("px-2 truncate", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>LISTA</th>
                    <th className={cn("px-2 text-right whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>FECHA</th>
                    <th className={cn("px-1 text-center whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3")} title="Estado del Programa">
                      ESTADO
                    </th>
                    {!hideActions && <th className={cn("px-1 text-center", compact ? "py-1" : "py-2.5 sm:py-3")}></th>}
                  </tr>
                </thead>
                <tbody className="bg-app-surface">
                  {sortedBota.length > 0 ? (
                    sortedBota.map((bota, idx) => {
                      const isNewGroup = idx === 0 || bota.lineaProduccion.id !== sortedBota[idx - 1].lineaProduccion.id;
                      const lineaContador = contadores?.porLinea.find((linea) => linea.lineaProduccionId === bota.lineaProduccion.id);
                      const frentes = bota.frentes ?? [];
                      const isHighlighted = Array.isArray(highlightedListadoId)
                        ? highlightedListadoId.includes(bota.id)
                        : highlightedListadoId === bota.id;
                      const isEntregando = Array.isArray(entregandoListadoId)
                        ? entregandoListadoId.includes(bota.id)
                        : entregandoListadoId === bota.id;
                      const isDescontando = Array.isArray(descontandoListadoId)
                        ? descontandoListadoId.includes(bota.id)
                        : descontandoListadoId === bota.id;
                      const isSelected = allowSelection && selectedBotaIds.includes(bota.id);

                      const estadoPrograma = isDescontando
                        ? 'DESCONTADO'
                        : isEntregando
                        ? 'ENTREGADO'
                        : bota.estado === 'DESCONTADO' || (frentes.length > 0 && frentes.every((f) => f.estado === 'DESCONTADO'))
                        ? 'DESCONTADO'
                        : bota.estado === 'ENTREGADO_A_PRODUCCION' || frentes.some((f) => f.estado === 'ENTREGADO')
                        ? 'ENTREGADO'
                        : bota.estado === 'SEPARADO' || frentes.some((f) => f.estado === 'SEPARADO')
                        ? 'SEPARADO'
                        : 'PENDIENTE';

                      const semaforo =
                        disableSemaforo || estadoPrograma === 'DESCONTADO'
                          ? 'VERDE'
                          : calcularSemaforoListado(bota.fechaRequerida, bota.lineaProduccion.diasTolerancia ?? 3);

                      return (
                        <Fragment key={`bota-row-fragment-${bota.id}`}>
                          {isNewGroup && idx > 0 && (
                            <tr key={`bota-separator-${bota.id}`} className={cn("bg-slate-200/60 dark:bg-slate-800/60 border-y border-border/80 select-none pointer-events-none", compact ? "h-1" : "h-3")} aria-hidden="true">
                              <td colSpan={allowSelection ? 6 : 5} className="p-0"></td>
                            </tr>
                          )}
                          {isNewGroup && (
                            <tr className="border-y border-border/70 bg-app-surface-muted/70">
                              <td colSpan={allowSelection ? 6 : 5} className={cn("px-2 font-bold uppercase tracking-wide text-text-secondary", compact ? "py-1 text-[10px]" : "py-1.5 text-xs")}>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                  <span>{bota.lineaProduccion.nombre}</span>
                                  {lineaContador && (lineaContador.total > 0 && lineaContador.rojo === lineaContador.total ? <span className="font-black text-danger">TOTAL <span className="tabular-nums">{lineaContador.total}</span></span> : <><span className="font-black">TOTAL <span className="tabular-nums text-text-primary">{lineaContador.total}</span></span><span className="font-black tabular-nums text-danger" title={`${lineaContador.rojo} listados en rojo`}>{lineaContador.rojo}</span></>)}
                                </div>
                              </td>
                            </tr>
                          )}
                          <tr
                            key={`bota-${bota.id}`}
                            className={cn(
                              "transition-colors",
                              compact ? "h-6 sm:h-[26px]" : "h-9 sm:h-10 md:h-11",
                              isDescontando
                                ? 'animate-descontar-success'
                                : isEntregando
                                ? 'animate-entregar-success'
                                : isHighlighted
                                ? 'animate-highlight-row'
                                : semaforo === 'ROJO'
                                ? 'bg-red-500/15 hover:bg-red-500/25 border-l-4 border-l-red-600'
                                : semaforo === 'AMARILLO'
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-l-4 border-l-amber-500'
                                : 'hover:bg-app-surface-muted/60 bg-app-surface',
                              idx > 0 && !isNewGroup ? 'border-t border-border/60' : ''
                            )}
                          >
                            {/* Checkbox de selección individual */}
                            {allowSelection && (
                              <td className={cn(
                                "px-1 text-center whitespace-nowrap py-0.5",
                                semaforo === 'ROJO'
                                  ? 'border-l-4 border-l-red-600'
                                  : semaforo === 'AMARILLO'
                                  ? 'border-l-4 border-l-amber-500'
                                  : 'border-l-4 border-l-transparent'
                              )}>
                                {!isItemOperable || isItemOperable(bota) ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`Seleccionar listado ${bota.numeroListado}`}
                                    checked={isSelected}
                                    onChange={() => onToggleSelectBota?.(bota.id)}
                                    className="w-4 h-4 rounded border-border text-brand-primary accent-brand-primary focus:ring-0 focus:outline-hidden cursor-pointer"
                                  />
                                ) : (
                                  <span className="text-text-muted/40 font-mono text-xs select-none">—</span>
                                )}
                              </td>
                            )}
                            {/* LINEA / MAQ visible en TODAS las filas */}
                            <td
                              title={bota.lineaProduccion.nombre.toUpperCase()}
                              className={cn(
                                "px-2 truncate font-bold leading-tight",
                                !allowSelection && (
                                  semaforo === 'ROJO'
                                    ? 'border-l-4 border-l-red-600'
                                    : semaforo === 'AMARILLO'
                                    ? 'border-l-4 border-l-amber-500'
                                    : 'border-l-4 border-l-transparent'
                                ),
                                compact ? "text-[11px] py-0.5" : "text-xs sm:text-[13px] md:text-sm py-1 sm:py-1.5 sm:px-2.5",
                                semaforo === 'ROJO'
                                  ? 'text-red-900 dark:text-red-200'
                                  : semaforo === 'AMARILLO'
                                  ? 'text-amber-900 dark:text-amber-200'
                                  : 'text-text-primary'
                              )}
                            >
                              {bota.lineaProduccion.nombre.toUpperCase()}
                            </td>

                            {/* LISTA con truncate (...) y tooltip */}
                            <td
                              title={bota.numeroListado}
                              className={cn(
                                "px-2 truncate font-mono font-bold leading-tight",
                                compact ? "text-xs sm:text-[13px] py-0.5" : "text-xs sm:text-sm md:text-[15px] sm:px-2.5",
                                semaforo === 'ROJO'
                                  ? 'text-red-950 dark:text-red-100 font-black'
                                  : semaforo === 'AMARILLO'
                                  ? 'text-amber-950 dark:text-amber-100 font-black'
                                  : 'text-text-primary',
                                !compact && isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : !compact ? 'py-1 sm:py-1.5' : ''
                              )}
                            >
                              {bota.numeroListado}
                            </td>

                            {/* FECHA a la derecha con semáforo */}
                            <td
                              className={cn(
                                "px-2 text-right whitespace-nowrap font-medium leading-tight",
                                compact ? "text-[10px] sm:text-[11px] py-0.5" : "text-[11px] sm:text-xs md:text-[13px] sm:px-2.5",
                                !compact && isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : !compact ? 'py-1 sm:py-1.5' : ''
                              )}
                            >
                              <span
                                className={cn(
                                  "inline-flex items-center",
                                  compact ? "gap-1 px-1 py-0 rounded-xs" : "gap-1.5 px-1.5 py-0.5 rounded-sm",
                                  semaforo === 'ROJO'
                                    ? 'text-red-700 dark:text-red-300 font-black'
                                    : semaforo === 'AMARILLO'
                                    ? 'text-amber-700 dark:text-amber-300 font-black'
                                    : 'text-text-secondary font-medium'
                                )}
                                title={
                                  semaforo === 'ROJO'
                                    ? `Excedido de tolerancia (${bota.lineaProduccion.diasTolerancia ?? 3} días sin descontar)`
                                    : semaforo === 'AMARILLO'
                                    ? `Próximo al límite (1 día restante de tolerancia)`
                                    : 'Dentro de fecha de tolerancia'
                                }
                              >
                                {semaforo === 'ROJO' && (
                                  <span className={cn("rounded-full bg-red-600 shrink-0 shadow-xs animate-pulse", compact ? "w-1.5 h-1.5" : "w-2 h-2")} />
                                )}
                                {semaforo === 'AMARILLO' && (
                                  <span className={cn("rounded-full bg-amber-500 shrink-0 shadow-xs", compact ? "w-1.5 h-1.5" : "w-2 h-2")} />
                                )}
                                {formatFecha(bota.fechaRequerida)}
                              </span>
                            </td>

                            {/* Indicador único de Estado del Programa */}
                            <td
                              className={cn(
                                "px-1 text-center whitespace-nowrap leading-none",
                                compact ? "py-0.5" : isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : 'py-1 sm:py-1.5'
                              )}
                            >
                              <IndicadorProgresoFrente
                                estado={estadoPrograma as EstadoFrenteMaterial}
                                label={bota.numeroListado}
                                isCancelado={bota.estado === 'CANCELADO'}
                                compact={compact}
                              />
                            </td>

                            {/* Acciones */}
                            {!hideActions && (
                              <td className="px-1 text-center whitespace-nowrap py-0.5">
                                <MenuAccionesFila row={bota} acciones={acciones} />
                              </td>
                            )}
                          </tr>
                        </Fragment>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={hideActions ? 4 : 5} className="py-10 text-center text-text-muted text-xs sm:text-sm">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <Icon name="inbox" size="sm" className="opacity-40" />
                          <span>Sin programas de BOTA</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* ================================================================= */}
            {/* LADO DERECHO: ACCESORIOS                                          */}
            {/* ================================================================= */}
            <div className={`flex flex-col min-w-0 bg-app-surface transition-all ${
              isAccesoriosDisabled ? 'opacity-35 pointer-events-none select-none grayscale-[0.6]' : ''
            }`}>
              {/* Encabezado ACCESORIOS centrado */}
              <div className={cn(
                "px-3 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center",
                compact ? "py-1" : "py-2.5 sm:py-3.5"
              )}>
                {contadores
                  ? <ContadorAreaHeader area="ACCESORIOS" label="ACCESORIOS" tone="secondary" contadores={contadores} />
                  : <span className={cn("font-extrabold text-brand-secondary tracking-widest uppercase", compact ? "text-xs sm:text-sm" : "text-sm sm:text-base md:text-lg")}>ACCESORIOS</span>}
              </div>

              <table className="w-full table-fixed border-collapse text-left bg-app-surface">
                {renderColGroup(allowSelection, hideActions)}
                <thead>
                  <tr className={cn(
                    "border-b border-border bg-app-surface text-text-secondary font-bold uppercase tracking-wider",
                    compact ? "text-[10px] sm:text-[11px]" : "text-xs sm:text-sm"
                  )}>
                    {allowSelection && (
                      <th className={cn("px-1 text-center", compact ? "py-1" : "py-2.5 sm:py-3")} aria-label="Selección de listados"></th>
                    )}
                    <th className={cn("px-2 whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>LINEA / MAQ</th>
                    <th className={cn("px-2 truncate", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>LISTA</th>
                    <th className={cn("px-2 text-right whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3 sm:px-2.5")}>FECHA</th>
                    <th className={cn("px-1 text-center whitespace-nowrap", compact ? "py-1" : "py-2.5 sm:py-3")} title="Estado del Programa">
                      ESTADO
                    </th>
                    {!hideActions && <th className={cn("px-1 text-center", compact ? "py-1" : "py-2.5 sm:py-3")}></th>}
                  </tr>
                </thead>
                <tbody className="bg-app-surface">
                  {sortedAccesorios.length > 0 ? (
                    sortedAccesorios.map((acc, idx) => {
                      const isNewGroup = idx === 0 || acc.lineaProduccion.id !== sortedAccesorios[idx - 1].lineaProduccion.id;
                      const lineaContador = contadores?.porLinea.find((linea) => linea.lineaProduccionId === acc.lineaProduccion.id);
                      const frentes = acc.frentes ?? [];
                      const isHighlighted = Array.isArray(highlightedListadoId)
                        ? highlightedListadoId.includes(acc.id)
                        : highlightedListadoId === acc.id;
                      const isEntregando = Array.isArray(entregandoListadoId)
                        ? entregandoListadoId.includes(acc.id)
                        : entregandoListadoId === acc.id;
                      const isDescontando = Array.isArray(descontandoListadoId)
                        ? descontandoListadoId.includes(acc.id)
                        : descontandoListadoId === acc.id;
                      const isSelected = allowSelection && selectedAccesoriosIds.includes(acc.id);

                      const estadoPrograma = isDescontando
                        ? 'DESCONTADO'
                        : isEntregando
                        ? 'ENTREGADO'
                        : acc.estado === 'DESCONTADO' || (frentes.length > 0 && frentes.every((f) => f.estado === 'DESCONTADO'))
                        ? 'DESCONTADO'
                        : acc.estado === 'ENTREGADO_A_PRODUCCION' || frentes.some((f) => f.estado === 'ENTREGADO')
                        ? 'ENTREGADO'
                        : acc.estado === 'SEPARADO' || frentes.some((f) => f.estado === 'SEPARADO')
                        ? 'SEPARADO'
                        : 'PENDIENTE';

                      const semaforo =
                        disableSemaforo || estadoPrograma === 'DESCONTADO'
                          ? 'VERDE'
                          : calcularSemaforoListado(acc.fechaRequerida, acc.lineaProduccion.diasTolerancia ?? 3);

                      return (
                        <Fragment key={`acc-row-fragment-${acc.id}`}>
                          {isNewGroup && idx > 0 && (
                            <tr key={`acc-separator-${acc.id}`} className={cn("bg-slate-200/60 dark:bg-slate-800/60 border-y border-border/80 select-none pointer-events-none", compact ? "h-1" : "h-3")} aria-hidden="true">
                              <td colSpan={allowSelection ? 6 : 5} className="p-0"></td>
                            </tr>
                          )}
                          {isNewGroup && (
                            <tr className="border-y border-border/70 bg-app-surface-muted/70">
                              <td colSpan={allowSelection ? 6 : 5} className={cn("px-2 font-bold uppercase tracking-wide text-text-secondary", compact ? "py-1 text-[10px]" : "py-1.5 text-xs")}>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                  <span>{acc.lineaProduccion.nombre}</span>
                                  {lineaContador && (lineaContador.total > 0 && lineaContador.rojo === lineaContador.total ? <span className="font-black text-danger">TOTAL <span className="tabular-nums">{lineaContador.total}</span></span> : <><span className="font-black">TOTAL <span className="tabular-nums text-text-primary">{lineaContador.total}</span></span><span className="font-black tabular-nums text-danger" title={`${lineaContador.rojo} listados en rojo`}>{lineaContador.rojo}</span></>)}
                                </div>
                              </td>
                            </tr>
                          )}
                          <tr
                            key={`acc-${acc.id}`}
                            className={cn(
                              "transition-colors",
                              compact ? "h-6 sm:h-[26px]" : "h-9 sm:h-10 md:h-11",
                              isDescontando
                                ? 'animate-descontar-success'
                                : isEntregando
                                ? 'animate-entregar-success'
                                : isHighlighted
                                ? 'animate-highlight-row'
                                : semaforo === 'ROJO'
                                ? 'bg-red-500/15 hover:bg-red-500/25 border-l-4 border-l-red-600'
                                : semaforo === 'AMARILLO'
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-l-4 border-l-amber-500'
                                : 'hover:bg-app-surface-muted/60 bg-app-surface',
                              idx > 0 && !isNewGroup ? 'border-t border-border/60' : ''
                            )}
                          >
                            {/* Checkbox de selección individual */}
                            {allowSelection && (
                              <td className={cn(
                                "px-1 text-center whitespace-nowrap py-0.5",
                                semaforo === 'ROJO'
                                  ? 'border-l-4 border-l-red-600'
                                  : semaforo === 'AMARILLO'
                                  ? 'border-l-4 border-l-amber-500'
                                  : 'border-l-4 border-l-transparent'
                              )}>
                                {!isItemOperable || isItemOperable(acc) ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`Seleccionar listado ${acc.numeroListado}`}
                                    checked={isSelected}
                                    onChange={() => onToggleSelectAccesorios?.(acc.id)}
                                    className="w-4 h-4 rounded border-border text-brand-primary accent-brand-primary focus:ring-0 focus:outline-hidden cursor-pointer"
                                  />
                                ) : (
                                  <span className="text-text-muted/40 font-mono text-xs select-none">—</span>
                                )}
                              </td>
                            )}
                            {/* LINEA / MAQ visible en TODAS las filas */}
                            <td
                              title={acc.lineaProduccion.nombre.toUpperCase()}
                              className={cn(
                                "px-2 truncate font-bold leading-tight",
                                !allowSelection && (
                                  semaforo === 'ROJO'
                                    ? 'border-l-4 border-l-red-600'
                                    : semaforo === 'AMARILLO'
                                    ? 'border-l-4 border-l-amber-500'
                                    : 'border-l-4 border-l-transparent'
                                ),
                                compact ? "text-[11px] py-0.5" : "text-xs sm:text-[13px] md:text-sm py-1 sm:py-1.5 sm:px-2.5",
                                semaforo === 'ROJO'
                                  ? 'text-red-900 dark:text-red-200'
                                  : semaforo === 'AMARILLO'
                                  ? 'text-amber-900 dark:text-amber-200'
                                  : 'text-text-primary'
                              )}
                            >
                              {acc.lineaProduccion.nombre.toUpperCase()}
                            </td>

                            {/* LISTA con truncate (...) y tooltip */}
                            <td
                              title={acc.numeroListado}
                              className={cn(
                                "px-2 truncate font-mono font-bold leading-tight",
                                compact ? "text-xs sm:text-[13px] py-0.5" : "text-xs sm:text-sm md:text-[15px] sm:px-2.5",
                                semaforo === 'ROJO'
                                  ? 'text-red-950 dark:text-red-100 font-black'
                                  : semaforo === 'AMARILLO'
                                  ? 'text-amber-950 dark:text-amber-100 font-black'
                                  : 'text-text-primary',
                                !compact && isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : !compact ? 'py-1 sm:py-1.5' : ''
                              )}
                            >
                              {acc.numeroListado}
                            </td>

                            {/* FECHA a la derecha con semáforo */}
                            <td
                              className={cn(
                                "px-2 text-right whitespace-nowrap font-medium leading-tight",
                                compact ? "text-[10px] sm:text-[11px] py-0.5" : "text-[11px] sm:text-xs md:text-[13px] sm:px-2.5",
                                !compact && isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : !compact ? 'py-1 sm:py-1.5' : ''
                              )}
                            >
                              <span
                                className={cn(
                                  "inline-flex items-center",
                                  compact ? "gap-1 px-1 py-0 rounded-xs" : "gap-1.5 px-1.5 py-0.5 rounded-sm",
                                  semaforo === 'ROJO'
                                    ? 'text-red-700 dark:text-red-300 font-black'
                                    : semaforo === 'AMARILLO'
                                    ? 'text-amber-700 dark:text-amber-300 font-black'
                                    : 'text-text-secondary font-medium'
                                )}
                                title={
                                  semaforo === 'ROJO'
                                    ? `Excedido de tolerancia (${acc.lineaProduccion.diasTolerancia ?? 3} días sin descontar)`
                                    : semaforo === 'AMARILLO'
                                    ? `Próximo al límite (1 día restante de tolerancia)`
                                    : 'Dentro de fecha de tolerancia'
                                }
                              >
                                {semaforo === 'ROJO' && (
                                  <span className={cn("rounded-full bg-red-600 shrink-0 shadow-xs animate-pulse", compact ? "w-1.5 h-1.5" : "w-2 h-2")} />
                                )}
                                {semaforo === 'AMARILLO' && (
                                  <span className={cn("rounded-full bg-amber-500 shrink-0 shadow-xs", compact ? "w-1.5 h-1.5" : "w-2 h-2")} />
                                )}
                                {formatFecha(acc.fechaRequerida)}
                              </span>
                            </td>

                            {/* Indicador único de Estado del Programa */}
                            <td
                              className={cn(
                                "px-1 text-center whitespace-nowrap leading-none",
                                compact ? "py-0.5" : isNewGroup ? 'pt-1.5 pb-1 sm:pt-2 sm:pb-1.5' : 'py-1 sm:py-1.5'
                              )}
                            >
                              <IndicadorProgresoFrente
                                estado={estadoPrograma as EstadoFrenteMaterial}
                                label={acc.numeroListado}
                                isCancelado={acc.estado === 'CANCELADO'}
                                compact={compact}
                              />
                            </td>

                            {/* Acciones */}
                            {!hideActions && (
                              <td className="px-1 text-center whitespace-nowrap py-0.5">
                               <MenuAccionesFila row={acc} acciones={acciones} />
                              </td>
                            )}
                          </tr>
                        </Fragment>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={hideActions ? 4 : 5} className="py-10 text-center text-text-muted text-xs sm:text-sm">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <Icon name="inbox" size="sm" className="opacity-40" />
                          <span>Sin programas de ACCESORIOS</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Paginación ──────────────────────────────────────────────────────── */}
      {pagination && (
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          itemsPerPage={pagination.itemsPerPage}
          onPageChange={pagination.onPageChange}
          variant="bar"
        />
      )}
    </div>
  );
}
