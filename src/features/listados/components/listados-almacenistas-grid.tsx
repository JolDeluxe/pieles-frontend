import { useMemo, Fragment, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils/cn';
import type {
  ListadoItem,
  AlmacenistaResumenItem,
  EstadoFrenteMaterial,
} from '../types/listados.types';

export interface ListadosAlmacenistasGridProps {
  almacenistas: AlmacenistaResumenItem[];
  listadosPendientes: ListadoItem[];
  formatFecha: (fecha: string) => string;
  isLoading?: boolean;
  onSelectListado?: (item: ListadoItem) => void;
  highlightedIds?: number | number[] | null;
  entregandoIds?: number | number[] | null;
  descontandoIds?: number | number[] | null;
  disableSemaforo?: boolean;
}

/**
 * Calcula el estado del semáforo para un listado/programa pendiente:
 * - 'ROJO': Fecha actual >= fechaRequerida + diasTolerancia.
 * - 'AMARILLO': Fecha actual == (fechaRequerida + diasTolerancia - 1 día).
 * - 'VERDE': A tiempo / dentro del plazo seguro.
 */
function calcularSemaforo(fechaRequeridaStr: string, diasTolerancia: number = 3): 'ROJO' | 'AMARILLO' | 'VERDE' {
  if (!fechaRequeridaStr) return 'VERDE';
  const solo = fechaRequeridaStr.includes('T') ? fechaRequeridaStr.slice(0, 10) : fechaRequeridaStr;
  const [y, m, d] = solo.split('-').map(Number);
  if (!y || !m || !d) return 'VERDE';

  const fechaReq = new Date(y, m - 1, d);
  fechaReq.setHours(0, 0, 0, 0);

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const diffTiempo = hoy.getTime() - fechaReq.getTime();
  const diasTranscurridos = Math.floor(diffTiempo / (1000 * 60 * 60 * 24));

  if (diasTranscurridos >= diasTolerancia) {
    return 'ROJO';
  }
  if (diasTranscurridos === diasTolerancia - 1) {
    return 'AMARILLO';
  }
  return 'VERDE';
}

function IndicadorProgresoFrente({
  estado,
  label,
}: {
  estado?: EstadoFrenteMaterial;
  label?: string;
}): ReactNode {
  if (!estado || estado === 'PENDIENTE') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        title={`${label ? `${label}: ` : ''}Pendiente`}
      >
        <Icon name="more_horiz" size="18px" className="text-text-muted/70 shrink-0" />
      </span>
    );
  }

  if (estado === 'SEPARADO') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        title={`${label ? `${label}: ` : ''}Entrega Afectada`}
      >
        <Icon name="check" size="16px" weight={800} className="text-orange-500 shrink-0" />
      </span>
    );
  }

  if (estado === 'ENTREGADO') {
    return (
      <span
        className="inline-flex items-center justify-center gap-1.5 select-none"
        title={`${label ? `${label}: ` : ''}Entrega Afectada + Regreso de Material`}
      >
        <Icon name="check" size="16px" weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size="16px" weight={800} className="text-emerald-600 shrink-0" />
      </span>
    );
  }

  if (estado === 'DESCONTADO') {
    return (
      <span
        className="inline-flex items-center justify-center gap-1.5 select-none"
        title={`${label ? `${label}: ` : ''}Descontado de Sistema`}
      >
        <Icon name="check" size="16px" weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size="16px" weight={800} className="text-emerald-600 shrink-0" />
        <Icon name="done_all" size="18px" weight={800} className="text-purple-600 shrink-0" />
      </span>
    );
  }

  return null;
}

function getFrentePrincipalEstado(
  item: ListadoItem,
  isEntregando: boolean,
  isDescontando: boolean,
): EstadoFrenteMaterial {
  if (isDescontando) return 'DESCONTADO';
  if (isEntregando) return 'ENTREGADO';
  if (item.frentes && item.frentes.length > 0 && item.frentes[0]) {
    return item.frentes[0].estado;
  }
  if (item.estado === 'ENTREGADO_A_PRODUCCION') return 'ENTREGADO';
  if (item.estado === 'SEPARADO' || item.estado === 'EN_PROCESO') return 'SEPARADO';
  if (item.estado === 'DESCONTADO') return 'DESCONTADO';
  return 'PENDIENTE';
}

function isIdInList(id: number, list?: number | number[] | null): boolean {
  if (!list) return false;
  return Array.isArray(list) ? list.includes(id) : list === id;
}

export function ListadosAlmacenistasGrid({
  almacenistas,
  listadosPendientes,
  formatFecha,
  isLoading = false,
  onSelectListado,
  highlightedIds = null,
  entregandoIds = null,
  descontandoIds = null,
  disableSemaforo = false,
}: ListadosAlmacenistasGridProps): ReactNode {
  // Agrupar listados elegibles (PENDIENTE y SEPARADO = Entrega Afectada, o que están animando su salida por Regreso de Material)
  const listadosPorLinea = useMemo(() => {
    const map = new Map<number, ListadoItem[]>();

    for (const item of listadosPendientes) {
      const lineaId = item.lineaProduccion?.id;
      if (!lineaId) continue;

      const isEntregando = isIdInList(item.id, entregandoIds);
      const isDescontando = isIdInList(item.id, descontandoIds);
      const estadoEfectivo = getFrentePrincipalEstado(item, isEntregando, isDescontando);

      // Solo incluir si está en PENDIENTE o SEPARADO (Entrega Afectada),
      // o si acaba de cambiar a Regreso de Material y está ejecutando la animación de parpadeo verde (isEntregando)
      if (estadoEfectivo !== 'PENDIENTE' && estadoEfectivo !== 'SEPARADO' && !isEntregando) {
        continue;
      }

      const list = map.get(lineaId) ?? [];
      list.push(item);
      map.set(lineaId, list);
    }

    return map;
  }, [listadosPendientes, entregandoIds, descontandoIds]);

  // Agrupar y ordenar programas por cada almacenista
  const gruposAlmacenistas = useMemo(() => {
    const ESTADO_PRIORITY: Record<EstadoFrenteMaterial, number> = {
      PENDIENTE: 1,
      SEPARADO: 2,
      ENTREGADO: 3,
      DESCONTADO: 4,
    };

    return almacenistas.map((alm) => {
      const lineas = alm.lineasAsignadas ?? [];
      const items: ListadoItem[] =
        lineas.length === 0
          ? [...listadosPendientes]
          : lineas.flatMap((lin) => listadosPorLinea.get(lin.id) ?? []);

      items.sort((a, b) => {
        const estA = getFrentePrincipalEstado(
          a,
          isIdInList(a.id, entregandoIds),
          isIdInList(a.id, descontandoIds),
        );
        const estB = getFrentePrincipalEstado(
          b,
          isIdInList(b.id, entregandoIds),
          isIdInList(b.id, descontandoIds),
        );
        const pA = ESTADO_PRIORITY[estA] ?? 99;
        const pB = ESTADO_PRIORITY[estB] ?? 99;
        if (pA !== pB) return pA - pB;
        const fa = a.fechaRequerida || '';
        const fb = b.fechaRequerida || '';
        if (fa !== fb) return fa.localeCompare(fb);
        return a.numeroListado.localeCompare(b.numeroListado);
      });

      const areaPrincipal = lineas[0]?.area ?? 'BOTA';

      return {
        almacenista: alm,
        lineas,
        areaPrincipal,
        items,
      };
    });
  }, [almacenistas, listadosPendientes, listadosPorLinea, entregandoIds, descontandoIds]);

  const botaGrupos = useMemo(
    () => gruposAlmacenistas.filter((g) => g.areaPrincipal === 'BOTA'),
    [gruposAlmacenistas],
  );

  const accesoriosGrupos = useMemo(
    () => gruposAlmacenistas.filter((g) => g.areaPrincipal !== 'BOTA'),
    [gruposAlmacenistas],
  );

  if (isLoading && almacenistas.length === 0) {
    return (
      <div className="w-full space-y-4">
        <div className="py-2 px-3 bg-app-surface/90 border border-border/80 rounded-lg flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-4 w-24" />
        </div>

        <div className="bg-app-surface border border-border rounded-xl shadow-2xs overflow-hidden w-full">
          <div className="w-full grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-center pb-2 border-b border-border">
                <Skeleton className="h-6 w-24" />
              </div>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={`sk-b-${i}`} className="flex items-center justify-between gap-3 py-2 px-2 border-b border-border/40">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-5 rounded-full" />
                </div>
              ))}
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-center pb-2 border-b border-border">
                <Skeleton className="h-6 w-32" />
              </div>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={`sk-a-${i}`} className="flex items-center justify-between gap-3 py-2 px-2 border-b border-border/40">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-5 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const renderGruposSide = (
    grupos: typeof gruposAlmacenistas,
    emptyLabel: string,
  ) => {
    const gruposConProgramas = grupos.filter((g) => g.items.length > 0);
    const gruposSinProgramas = grupos.filter((g) => g.items.length === 0);

    if (gruposConProgramas.length === 0) {
      return (
        <tbody>
          <tr>
            <td colSpan={4} className="py-10 text-center text-text-muted text-xs sm:text-sm">
              <div className="flex flex-col items-center justify-center gap-1.5">
                <Icon name="task_alt" size="sm" className="text-emerald-600/60" />
                <span>{emptyLabel}</span>
              </div>
            </td>
          </tr>
        </tbody>
      );
    }

    return (
      <tbody className="bg-app-surface">
        {gruposConProgramas.map((grupo, groupIdx) => {
          const { almacenista, lineas, items } = grupo;
          const lineaNombres = lineas.map((l) => l.nombre).join(' · ');

          return (
            <Fragment key={`alm-group-${almacenista.id}`}>
              {groupIdx > 0 && (
                <tr
                  className="bg-slate-100/70 border-y border-border/80 h-2.5 select-none pointer-events-none"
                  aria-hidden="true"
                >
                  <td colSpan={4} className="p-0" />
                </tr>
              )}

              {/* Encabezado de grupo del Almacenista */}
              <tr className="bg-cuadra-arena/40 border-b border-border/70">
                <td colSpan={4} className="py-1.5 px-2.5 sm:px-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon name="person" size="14px" className="text-brand-primary shrink-0" />
                      <span className="font-black text-xs sm:text-[13px] text-text-primary uppercase tracking-wide truncate">
                        {almacenista.nombre}
                      </span>
                      {lineaNombres && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-app-surface border border-border/80 text-text-secondary shrink-0">
                          {lineaNombres}
                        </span>
                      )}
                    </div>
                    <span className="px-2 py-0.2 rounded-full text-[11px] font-mono font-black bg-brand-primary/12 text-brand-primary border border-brand-primary/25 shrink-0">
                      {items.length}
                    </span>
                  </div>
                </td>
              </tr>

              {/* Filas de programas pendientes del almacenista */}
              {items.map((item, idx) => {
                const isHighlighted = isIdInList(item.id, highlightedIds);
                const isEntregando = isIdInList(item.id, entregandoIds);
                const isDescontando = isIdInList(item.id, descontandoIds);

                const estadoPrograma = getFrentePrincipalEstado(
                  item,
                  isEntregando,
                  isDescontando,
                );

                const semaforo =
                  disableSemaforo || estadoPrograma === 'DESCONTADO'
                    ? 'VERDE'
                    : calcularSemaforo(
                        item.fechaRequerida,
                        item.lineaProduccion.diasTolerancia ?? 3,
                      );

                return (
                  <tr
                    key={`alm-item-${almacenista.id}-${item.id}`}
                    onClick={() => onSelectListado?.(item)}
                    className={cn(
                      'transition-colors h-8 sm:h-9 md:h-10',
                      onSelectListado && 'cursor-pointer',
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
                                : 'bg-app-surface hover:bg-app-surface-muted/60',
                      idx > 0 && 'border-t border-border/50',
                    )}
                  >
                    {/* LÍNEA / MAQ */}
                    <td
                      title={item.lineaProduccion.nombre.toUpperCase()}
                      className={cn(
                        'px-2 sm:px-2.5 truncate text-xs sm:text-[13px] py-1 font-bold',
                        semaforo === 'ROJO'
                          ? 'text-red-900 dark:text-red-200'
                          : semaforo === 'AMARILLO'
                            ? 'text-amber-900 dark:text-amber-200'
                            : 'text-text-secondary',
                      )}
                    >
                      {item.lineaProduccion.nombre.toUpperCase()}
                    </td>

                    {/* LISTA */}
                    <td
                      title={item.numeroListado}
                      className={cn(
                        'px-2 sm:px-2.5 truncate font-mono font-bold text-xs sm:text-sm md:text-[15px] py-1',
                        semaforo === 'ROJO'
                          ? 'text-red-950 dark:text-red-100 font-black'
                          : semaforo === 'AMARILLO'
                            ? 'text-amber-950 dark:text-amber-100 font-black'
                            : 'text-text-primary',
                      )}
                    >
                      {item.numeroListado}
                    </td>

                    {/* FECHA */}
                    <td className="px-2 sm:px-2.5 text-right whitespace-nowrap text-[11px] sm:text-xs md:text-[13px] font-bold py-1">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm',
                          semaforo === 'ROJO'
                            ? 'text-red-700 dark:text-red-300 font-black'
                            : semaforo === 'AMARILLO'
                              ? 'text-amber-700 dark:text-amber-300 font-black'
                              : 'text-text-secondary font-medium',
                        )}
                      >
                        {semaforo === 'ROJO' && (
                          <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 shadow-xs animate-pulse" />
                        )}
                        {semaforo === 'AMARILLO' && (
                          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 shadow-xs" />
                        )}
                        {formatFecha(item.fechaRequerida)}
                      </span>
                    </td>

                    {/* ESTADO */}
                    <td className="px-1 text-center whitespace-nowrap py-1">
                      <IndicadorProgresoFrente
                        estado={estadoPrograma}
                        label={item.numeroListado}
                      />
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          );
        })}

        {/* Resumen discreto de almacenistas al día (sin pendientes) */}
        {gruposSinProgramas.length > 0 && (
          <tr className="bg-app-surface-muted/30 border-t border-border/80">
            <td colSpan={4} className="py-2 px-3">
              <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-text-muted">
                <Icon name="task_alt" size="13px" className="text-emerald-600 shrink-0" />
                <span className="font-semibold text-text-secondary">Al día (0 pendientes):</span>
                {gruposSinProgramas.map((g) => (
                  <span
                    key={g.almacenista.id}
                    className="px-1.5 py-0.2 rounded bg-app-surface border border-border/60 text-[10px] font-medium text-text-secondary"
                  >
                    {g.almacenista.nombre}
                  </span>
                ))}
              </div>
            </td>
          </tr>
        )}
      </tbody>
    );
  };

  return (
    <div className="w-full space-y-3">
      {/* ─── Barra Superior de Leyenda de Progreso ────────── */}
      <div className="py-1.5 px-3 bg-app-surface/90 border border-border/80 rounded-lg shadow-2xs flex items-center justify-between text-xs text-text-muted gap-3 flex-wrap">
        <div className="flex items-center gap-3 sm:gap-5 flex-wrap">
          <span className="flex items-center gap-1.5 font-medium">
            <Icon name="more_horiz" size="18px" className="text-text-muted/70 shrink-0" />
            <span className="text-text-secondary font-semibold">Pendiente</span>
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <Icon name="check" size="16px" weight={800} className="text-orange-500 shrink-0" />
            <span className="text-text-secondary font-semibold">Entrega Afectada</span>
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <Icon name="check" size="16px" weight={800} className="text-emerald-600 shrink-0" />
            <span className="text-text-secondary font-semibold">Regreso de Material</span>
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
          <Icon name="badge" size="15px" className="text-brand-primary" />
          <span>{almacenistas.length} Almacenistas</span>
        </div>
      </div>

      {/* ─── Tabla Unificada Paralela Agrupada por Almacenista (BOTA | ACCESORIOS) ──── */}
      <div className="bg-app-surface border border-border rounded-xl shadow-2xs overflow-hidden w-full">
        <div className="overflow-x-auto w-full custom-scrollbar">
          <div className="w-full min-w-[980px] grid grid-cols-2 divide-x divide-border items-stretch">
            {/* ================================================================= */}
            {/* LADO IZQUIERDO: BOTA                                              */}
            {/* ================================================================= */}
            <div className="flex flex-col min-w-0 bg-app-surface">
              <div className="py-2 sm:py-2.5 px-4 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center">
                <span className="font-black text-brand-primary tracking-widest text-sm sm:text-base uppercase">
                  BOTA
                </span>
              </div>

              <table className="w-full table-fixed border-collapse text-left bg-app-surface">
                <colgroup>
                  <col className="w-[30%]" />
                  <col className="w-[34%]" />
                  <col className="w-[22%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border bg-app-surface text-text-secondary text-xs font-bold uppercase tracking-wider">
                    <th className="py-2 px-2 sm:px-2.5 whitespace-nowrap">LINEA / MAQ</th>
                    <th className="py-2 px-2 sm:px-2.5 truncate">LISTA</th>
                    <th className="py-2 px-2 sm:px-2.5 text-right whitespace-nowrap">FECHA</th>
                    <th className="py-2 px-1 text-center whitespace-nowrap">ESTADO</th>
                  </tr>
                </thead>
                {renderGruposSide(botaGrupos, 'Sin programas pendientes en BOTA')}
              </table>
            </div>

            {/* ================================================================= */}
            {/* LADO DERECHO: ACCESORIOS                                          */}
            {/* ================================================================= */}
            <div className="flex flex-col min-w-0 bg-app-surface">
              <div className="py-2 sm:py-2.5 px-4 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center">
                <span className="font-extrabold text-brand-secondary tracking-widest text-sm sm:text-base uppercase">
                  ACCESORIOS
                </span>
              </div>

              <table className="w-full table-fixed border-collapse text-left bg-app-surface">
                <colgroup>
                  <col className="w-[30%]" />
                  <col className="w-[34%]" />
                  <col className="w-[22%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border bg-app-surface text-text-secondary text-xs font-bold uppercase tracking-wider">
                    <th className="py-2 px-2 sm:px-2.5 whitespace-nowrap">LINEA / MAQ</th>
                    <th className="py-2 px-2 sm:px-2.5 truncate">LISTA</th>
                    <th className="py-2 px-2 sm:px-2.5 text-right whitespace-nowrap">FECHA</th>
                    <th className="py-2 px-1 text-center whitespace-nowrap">ESTADO</th>
                  </tr>
                </thead>
                {renderGruposSide(accesoriosGrupos, 'Sin programas pendientes en ACCESORIOS')}
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
