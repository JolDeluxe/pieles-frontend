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
        <Icon name="more_horiz" size="14px" className="text-text-muted/70 shrink-0" />
      </span>
    );
  }

  if (estado === 'SEPARADO') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        title={`${label ? `${label}: ` : ''}Entrega Afectada`}
      >
        <Icon name="check" size="13px" weight={800} className="text-orange-500 shrink-0" />
      </span>
    );
  }

  if (estado === 'ENTREGADO') {
    return (
      <span
        className="inline-flex items-center justify-center gap-1 select-none"
        title={`${label ? `${label}: ` : ''}Entrega Afectada + Regreso de Material`}
      >
        <Icon name="check" size="13px" weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size="13px" weight={800} className="text-emerald-600 shrink-0" />
      </span>
    );
  }

  if (estado === 'DESCONTADO') {
    return (
      <span
        className="inline-flex items-center justify-center gap-1 select-none"
        title={`${label ? `${label}: ` : ''}Descontado de Sistema`}
      >
        <Icon name="check" size="13px" weight={800} className="text-orange-500 shrink-0" />
        <Icon name="check" size="13px" weight={800} className="text-emerald-600 shrink-0" />
        <Icon name="done_all" size="14px" weight={800} className="text-purple-600 shrink-0" />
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

  // Agrupar y ordenar programas por cada almacenista DESGLOSADOS POR ÁREA (BOTA vs ACCESORIOS)
  // Dentro de cada almacenista, los programas se ordenan rigurosamente por:
  // 1. ORDEN oficial de la línea de producción (orden)
  // 2. FECHA requerida (cronológico)
  // 3. NÚMERO de listado
  // Y a su vez, los bloques de almacenistas se ordenan según el orden de sus líneas de producción.
  const gruposAlmacenistasPorArea = useMemo(() => {
    const bota: {
      almacenista: (typeof almacenistas)[0];
      items: ListadoItem[];
      minOrden: number;
    }[] = [];

    const accesorios: {
      almacenista: (typeof almacenistas)[0];
      items: ListadoItem[];
      minOrden: number;
    }[] = [];

    const sortProgramas = (items: ListadoItem[]) => {
      items.sort((a, b) => {
        const ordA = a.lineaProduccion.orden ?? 9999;
        const ordB = b.lineaProduccion.orden ?? 9999;
        if (ordA !== ordB) return ordA - ordB;
        const lineaComp = a.lineaProduccion.nombre.localeCompare(b.lineaProduccion.nombre);
        if (lineaComp !== 0) return lineaComp;
        const fa = a.fechaRequerida || '';
        const fb = b.fechaRequerida || '';
        if (fa !== fb) return fa.localeCompare(fb);
        return a.numeroListado.localeCompare(b.numeroListado);
      });
    };

    for (const alm of almacenistas) {
      const lineas = alm.lineasAsignadas ?? [];
      // Solo las líneas TITULARES (las que realmente pertenecen al almacenista)
      // se proyectan bajo su nombre en el tablero.
      // Las líneas de APOYO (o acceso global comodín sin línea titular) otorgan permiso operativo
      // para separar/recibir, pero no duplican los programas de otros almacenistas en el monitor.
      const lineasTitulares = lineas.filter((l) => (l.tipoAsignacion ?? 'TITULAR') === 'TITULAR');
      if (lineasTitulares.length === 0) {
        continue;
      }

      // Programas de BOTA titulares para este almacenista
      const lineasBota = lineasTitulares.filter((l) => l.area === 'BOTA');
      if (lineasBota.length > 0) {
        const itemsBota: ListadoItem[] = lineasBota.flatMap(
          (lin) => listadosPorLinea.get(lin.id) ?? [],
        );

        sortProgramas(itemsBota);

        if (itemsBota.length > 0) {
          const minOrden = itemsBota[0]?.lineaProduccion.orden ?? 9999;
          bota.push({
            almacenista: alm,
            items: itemsBota,
            minOrden,
          });
        }
      }

      // Programas de ACCESORIOS titulares para este almacenista
      const lineasAcc = lineasTitulares.filter((l) => l.area !== 'BOTA');
      if (lineasAcc.length > 0) {
        const itemsAcc: ListadoItem[] = lineasAcc.flatMap(
          (lin) => listadosPorLinea.get(lin.id) ?? [],
        );

        sortProgramas(itemsAcc);

        if (itemsAcc.length > 0) {
          const minOrden = itemsAcc[0]?.lineaProduccion.orden ?? 9999;
          accesorios.push({
            almacenista: alm,
            items: itemsAcc,
            minOrden,
          });
        }
      }
    }

    // Ordenar los grupos de almacenistas por el orden de sus líneas de producción
    bota.sort((a, b) => {
      if (a.minOrden !== b.minOrden) return a.minOrden - b.minOrden;
      return a.almacenista.nombre.localeCompare(b.almacenista.nombre, 'es');
    });

    accesorios.sort((a, b) => {
      if (a.minOrden !== b.minOrden) return a.minOrden - b.minOrden;
      return a.almacenista.nombre.localeCompare(b.almacenista.nombre, 'es');
    });

    return { bota, accesorios };
  }, [almacenistas, listadosPendientes, listadosPorLinea]);

  const botaGrupos = gruposAlmacenistasPorArea.bota;
  const accesoriosGrupos = gruposAlmacenistasPorArea.accesorios;

  // Determinar escala adaptativa según el volumen de programas
  // Si hay pocos programas (<= 10), se usa escala amplia ("spacious")
  // Si hay una cantidad moderada (<= 18), se usa escala media ("normal")
  // Si hay muchos programas (> 18), se usa escala ultra compacta ("compact")
  const maxItemsPerColumn = useMemo(() => {
    const botaTotal = botaGrupos.reduce((acc, g) => acc + g.items.length, 0);
    const accTotal = accesoriosGrupos.reduce((acc, g) => acc + g.items.length, 0);
    return Math.max(botaTotal, accTotal);
  }, [botaGrupos, accesoriosGrupos]);

  // Nivel de densidad dinámico
  const density = useMemo(() => {
    if (maxItemsPerColumn <= 10) return 'spacious';
    if (maxItemsPerColumn <= 18) return 'normal';
    return 'compact';
  }, [maxItemsPerColumn]);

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
    grupos: {
      almacenista: (typeof almacenistas)[0];
      items: ListadoItem[];
    }[],
    emptyLabel: string,
  ) => {
    const gruposConProgramas = grupos.filter((g) => g.items.length > 0);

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
          const { almacenista, items } = grupo;

          return (
            <Fragment key={`alm-group-${almacenista.id}`}>
              {groupIdx > 0 && (
                <tr
                  className="bg-slate-200/60 dark:bg-slate-800/60 border-y border-border/80 h-1 select-none pointer-events-none"
                  aria-hidden="true"
                >
                  <td colSpan={4} className="p-0" />
                </tr>
              )}

              {/* Encabezado de grupo del Almacenista */}
              <tr className="bg-cuadra-arena/35 border-b border-border/70">
                <td
                  colSpan={4}
                  className={cn(
                    'transition-all',
                    density === 'spacious'
                      ? 'py-3 px-4'
                      : density === 'normal'
                        ? 'py-2 px-3.5'
                        : 'py-1.5 px-3',
                  )}
                >
                  <div className="flex items-center justify-between gap-3 leading-none">
                    <div className="flex items-center gap-3 min-w-0">
                      {almacenista.fotoUrl ? (
                        <img
                          src={almacenista.fotoUrl}
                          alt={almacenista.nombre}
                          className={cn(
                            'rounded-full object-cover border-2 border-brand-primary/40 shrink-0 shadow-xs transition-all',
                            density === 'spacious'
                              ? 'w-14 h-14 sm:w-16 sm:h-16'
                              : density === 'normal'
                                ? 'w-11 h-11 sm:w-12 sm:h-12'
                                : 'w-10 h-10 sm:w-11 sm:h-11',
                          )}
                        />
                      ) : (
                        <div
                          className={cn(
                            'rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center font-bold shrink-0 border border-brand-primary/20 transition-all',
                            density === 'spacious'
                              ? 'w-14 h-14 sm:w-16 sm:h-16 text-lg'
                              : density === 'normal'
                                ? 'w-11 h-11 sm:w-12 sm:h-12 text-base'
                                : 'w-10 h-10 sm:w-11 sm:h-11 text-sm',
                          )}
                        >
                          <Icon
                            name="person"
                            size={
                              density === 'spacious'
                                ? '30px'
                                : density === 'normal'
                                  ? '24px'
                                  : '20px'
                            }
                            className="text-brand-primary"
                          />
                        </div>
                      )}
                      <span
                        className={cn(
                          'font-black text-text-primary uppercase tracking-wide truncate transition-all',
                          density === 'spacious'
                            ? 'text-base sm:text-lg'
                            : density === 'normal'
                              ? 'text-sm sm:text-[15px]'
                              : 'text-[13px] sm:text-sm',
                        )}
                      >
                        {almacenista.nombre}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'rounded-full font-mono font-black bg-brand-primary/12 text-brand-primary border border-brand-primary/25 shrink-0 transition-all',
                        density === 'spacious'
                          ? 'px-3 py-1.5 text-sm'
                          : density === 'normal'
                            ? 'px-2.5 py-1 text-xs'
                            : 'px-2 py-0.5 text-[11px]',
                      )}
                    >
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
                      'transition-colors',
                      density === 'spacious'
                        ? 'h-10 sm:h-11'
                        : density === 'normal'
                          ? 'h-8 sm:h-9'
                          : 'h-6 sm:h-[26px]',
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
                                : 'hover:bg-app-surface-muted/60 bg-app-surface',
                      idx > 0 && 'border-t border-border/40',
                    )}
                  >
                    {/* LÍNEA / MAQ */}
                    <td
                      title={item.lineaProduccion.nombre.toUpperCase()}
                      className={cn(
                        'px-2 truncate font-bold leading-tight transition-all',
                        density === 'spacious'
                          ? 'text-sm sm:text-base py-1.5'
                          : density === 'normal'
                            ? 'text-xs sm:text-[13px] py-1'
                            : 'text-[11px] py-0.5',
                        semaforo === 'ROJO'
                          ? 'border-l-4 border-l-red-600 text-red-900 dark:text-red-200'
                          : semaforo === 'AMARILLO'
                            ? 'border-l-4 border-l-amber-500 text-amber-900 dark:text-amber-200'
                            : 'border-l-4 border-l-transparent text-text-primary',
                      )}
                    >
                      {item.lineaProduccion.nombre.toUpperCase()}
                    </td>

                    {/* LISTA */}
                    <td
                      title={item.numeroListado}
                      className={cn(
                        'px-2 truncate font-mono font-bold leading-tight transition-all',
                        density === 'spacious'
                          ? 'text-base sm:text-lg py-1.5'
                          : density === 'normal'
                            ? 'text-sm sm:text-[15px] py-1'
                            : 'text-xs sm:text-[13px] py-0.5',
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
                    <td
                      className={cn(
                        'px-2 text-right whitespace-nowrap font-medium leading-tight transition-all',
                        density === 'spacious'
                          ? 'text-xs sm:text-sm py-1.5'
                          : density === 'normal'
                            ? 'text-[11px] sm:text-xs py-1'
                            : 'text-[10px] sm:text-[11px] py-0.5',
                      )}
                    >
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-sm transition-all',
                          density === 'spacious'
                            ? 'px-2 py-1 text-xs sm:text-sm'
                            : 'px-1.5 py-0.5',
                          semaforo === 'ROJO'
                            ? 'text-red-700 dark:text-red-300 font-black'
                            : semaforo === 'AMARILLO'
                              ? 'text-amber-700 dark:text-amber-300 font-black'
                              : 'text-text-secondary font-medium',
                        )}
                        title={
                          semaforo === 'ROJO'
                            ? `Excedido de tolerancia (${item.lineaProduccion.diasTolerancia ?? 3} días sin descontar)`
                            : semaforo === 'AMARILLO'
                              ? 'Próximo al límite (1 día restante de tolerancia)'
                              : 'Dentro de fecha de tolerancia'
                        }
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
                    <td className="px-1 text-center whitespace-nowrap py-0.5 leading-none">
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
      </tbody>
    );
  };

  return (
    <div className="w-full space-y-1.5">
      {/* ─── Barra Superior de Leyenda de Progreso ────────── */}
      <div className="py-1 px-2.5 bg-app-surface/90 border border-border/80 rounded-lg shadow-2xs flex items-center justify-between text-[11px] text-text-muted gap-2 flex-wrap">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <span className="flex items-center gap-1 font-medium">
            <Icon name="more_horiz" size="14px" className="text-text-muted/70 shrink-0" />
            <span className="text-text-secondary font-semibold">Pendiente</span>
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Icon name="check" size="13px" weight={800} className="text-orange-500 shrink-0" />
            <span className="text-text-secondary font-semibold">Entrega Afectada</span>
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Icon name="check" size="13px" weight={800} className="text-emerald-600 shrink-0" />
            <span className="text-text-secondary font-semibold">Regreso de Material</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-secondary">
          <Icon name="badge" size="13px" className="text-brand-primary" />
          <span>{almacenistas.length} Almacenistas</span>
        </div>
      </div>

      {/* ─── Tabla Unificada Paralela Agrupada por Almacenista (BOTA | ACCESORIOS) ──── */}
      <div className="bg-app-surface border border-border rounded-xl shadow-2xs overflow-hidden w-full">
        <div className="overflow-x-auto w-full custom-scrollbar">
          <div className="w-full min-w-[880px] grid grid-cols-2 divide-x divide-border items-stretch">
            {/* ================================================================= */}
            {/* LADO IZQUIERDO: BOTA                                              */}
            {/* ================================================================= */}
            <div className="flex flex-col min-w-0 bg-app-surface">
              <div
                className={cn(
                  'px-3 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center transition-all',
                  density === 'spacious' ? 'py-2.5' : density === 'normal' ? 'py-1.5' : 'py-1',
                )}
              >
                <span
                  className={cn(
                    'font-black text-brand-primary tracking-widest uppercase transition-all',
                    density === 'spacious'
                      ? 'text-sm sm:text-base'
                      : density === 'normal'
                        ? 'text-xs sm:text-sm'
                        : 'text-xs sm:text-sm',
                  )}
                >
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
                  <tr
                    className={cn(
                      'border-b border-border bg-app-surface text-text-secondary font-bold uppercase tracking-wider transition-all',
                      density === 'spacious'
                        ? 'text-xs sm:text-[13px]'
                        : density === 'normal'
                          ? 'text-[11px] sm:text-xs'
                          : 'text-[10px] sm:text-[11px]',
                    )}
                  >
                    <th
                      className={cn(
                        'px-2 whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      LINEA / MAQ
                    </th>
                    <th
                      className={cn(
                        'px-2 truncate',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      LISTA
                    </th>
                    <th
                      className={cn(
                        'px-2 text-right whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      FECHA
                    </th>
                    <th
                      className={cn(
                        'px-1 text-center whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      ESTADO
                    </th>
                  </tr>
                </thead>
                {renderGruposSide(botaGrupos, 'Sin programas pendientes en BOTA')}
              </table>
            </div>

            {/* ================================================================= */}
            {/* LADO DERECHO: ACCESORIOS                                          */}
            {/* ================================================================= */}
            <div className="flex flex-col min-w-0 bg-app-surface">
              <div
                className={cn(
                  'px-3 bg-app-surface-muted/60 border-b border-border flex items-center justify-center gap-2 text-center transition-all',
                  density === 'spacious' ? 'py-2.5' : density === 'normal' ? 'py-1.5' : 'py-1',
                )}
              >
                <span
                  className={cn(
                    'font-extrabold text-brand-secondary tracking-widest uppercase transition-all',
                    density === 'spacious'
                      ? 'text-sm sm:text-base'
                      : density === 'normal'
                        ? 'text-xs sm:text-sm'
                        : 'text-xs sm:text-sm',
                  )}
                >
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
                  <tr
                    className={cn(
                      'border-b border-border bg-app-surface text-text-secondary font-bold uppercase tracking-wider transition-all',
                      density === 'spacious'
                        ? 'text-xs sm:text-[13px]'
                        : density === 'normal'
                          ? 'text-[11px] sm:text-xs'
                          : 'text-[10px] sm:text-[11px]',
                    )}
                  >
                    <th
                      className={cn(
                        'px-2 whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      LINEA / MAQ
                    </th>
                    <th
                      className={cn(
                        'px-2 truncate',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      LISTA
                    </th>
                    <th
                      className={cn(
                        'px-2 text-right whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      FECHA
                    </th>
                    <th
                      className={cn(
                        'px-1 text-center whitespace-nowrap',
                        density === 'spacious' ? 'py-2' : density === 'normal' ? 'py-1.5' : 'py-1',
                      )}
                    >
                      ESTADO
                    </th>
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
