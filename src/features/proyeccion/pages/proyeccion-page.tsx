import { useState, useMemo, useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { useLayoutUI } from '@/layouts/use-layout-ui';

// Listados y Almacenistas
import { useListados } from '@/features/listados/hooks/use-listados';
import { useLineasProduccion } from '@/features/listados/hooks/use-lineas-produccion';
import { useAlmacenistas } from '@/features/listados/hooks/use-almacenistas';
import { ListadosPendientesParalelaTable } from '@/features/listados/components/listados-pendientes-paralela-table';
import { ListadosAlmacenistasGrid } from '@/features/listados/components/listados-almacenistas-grid';
import { clasificarListadosPorArea } from '@/features/listados/utils/classify-listados';

import type { ModuloProyeccion, ProyeccionPageProps } from '../types/proyeccion.types';

/** Formato fecha seguro dd/mm/aaaa */
function formatFecha(fechaStr: string): string {
  if (!fechaStr) return '—';
  const solo = fechaStr.includes('T') ? fechaStr.slice(0, 10) : fechaStr;
  const [year, month, day] = solo.split('-');
  if (!year || !month || !day) return fechaStr;
  return `${day}/${month}/${year}`;
}

const INACTIVITY_MS = 10 * 1000; // 10 segundos para activar pantalla completa por inactividad
const ROTATION_INTERVAL_MS = 18 * 1000; // 18 segundos para alternar entre Programas y Almacenistas

/**
 * Pantalla Principal de PROYECCIÓN DE PLANTA.
 * Muestra los programas pendientes y la vista por almacenistas con rotación automática.
 */
export function ProyeccionPage(props?: ProyeccionPageProps): ReactNode {
  const { hasPermission } = usePermissions();
  const { fullscreenMode, setFullscreenMode } = useLayoutUI();
  const canVerListados = hasPermission('listado:ver');
  const canVer = canVerListados;

  // ─── Reloj Digital (actualización cada segundo) ─────────────────────────────
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeString = currentTime.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const dateString = currentTime.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // ─── Datos de Listados Pendientes ───────────────────────────────────────────
  const {
    items: itemsListados,
    isLoading: isLoadingListados,
    error: errorListados,
    reloadListados,
    highlightedIds: highlightedListadosIds,
    entregandoIds: entregandoListadosIds,
    descontandoIds: descontandoListadosIds,
  } = useListados({
    fixedEstado: 'PENDIENTE,SEPARADO,ENTREGADO_A_PRODUCCION',
    modoGlobal: true,
    customLimit: 1000,
  });

  const { todasLasLineas } = useLineasProduccion();

  const {
    almacenistas,
    isLoading: isLoadingAlmacenistas,
    error: errorAlmacenistas,
    reloadAlmacenistas,
  } = useAlmacenistas();

  const itemsListadosPendientes = useMemo(() => {
    return itemsListados.filter((item) => {
      if (descontandoListadosIds.includes(item.id) || entregandoListadosIds.includes(item.id)) {
        return true;
      }
      if ((item.estado as string) === 'CANCELADO' || (item.estado as string) === 'DESCONTADO') {
        return false;
      }
      if (item.frentes && item.frentes.length > 0) {
        return item.frentes.some((f) => f.estado !== 'DESCONTADO');
      }
      return (item.estado as string) !== 'DESCONTADO' && (item.estado as string) !== 'CANCELADO';
    });
  }, [itemsListados, descontandoListadosIds, entregandoListadosIds]);

  const {
    botaItems: listadosBota,
    accesoriosItems: listadosAccesorios,
    noClasificados: listadosNoClasificados,
  } = useMemo(() => {
    return clasificarListadosPorArea(itemsListadosPendientes, todasLasLineas);
  }, [itemsListadosPendientes, todasLasLineas]);

  // ─── Control de Vistas y Rotación Automática (Programas <-> Almacenistas) ───
  const [activeTab, setActiveTab] = useState<ModuloProyeccion>(
    props?.initialVista === 'almacenistas' ? 'almacenistas' : 'listados',
  );
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [rotationProgress, setRotationProgress] = useState<number>(0);

  useEffect(() => {
    if (!autoRotate) {
      setRotationProgress(0);
      return;
    }

    const startTime = Date.now();
    const tickInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, (elapsed / ROTATION_INTERVAL_MS) * 100);
      setRotationProgress(pct);
    }, 150);

    const switchTimeout = setTimeout(() => {
      setActiveTab((prev) => (prev === 'listados' ? 'almacenistas' : 'listados'));
      setRotationProgress(0);
    }, ROTATION_INTERVAL_MS);

    return () => {
      clearInterval(tickInterval);
      clearTimeout(switchTimeout);
    };
  }, [autoRotate, activeTab]);

  const handleSelectTab = (tab: ModuloProyeccion) => {
    setActiveTab(tab);
    setRotationProgress(0);
  };

  // ─── Modo Pantalla Completa, Nav Reactivo & Detección de Inactividad ────────
  const containerRef = useRef<HTMLDivElement>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isNavHovered, setIsNavHovered] = useState<boolean>(false);

  // En pantalla completa el nav es compacto por defecto y crece suavemente al acercar el cursor
  const isNavCompact = fullscreenMode && !isNavHovered;

  const toggleFullscreen = async () => {
    try {
      if (!fullscreenMode) {
        setFullscreenMode(true);
        if (containerRef.current && !document.fullscreenElement) {
          await containerRef.current.requestFullscreen().catch(() => {});
        }
      } else {
        setFullscreenMode(false);
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
      }
    } catch {
      // Ignorar bloqueos de API de navegadores
    }
  };

  // Tecla Escape para salir de pantalla completa
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreenMode) {
        setFullscreenMode(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullscreenMode, setFullscreenMode]);

  // Sincronizar si el usuario sale del fullscreen nativo del navegador
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && fullscreenMode) {
        setFullscreenMode(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [fullscreenMode, setFullscreenMode]);

  // Limpiar fullscreenMode si el usuario navega a otra pantalla
  useEffect(() => {
    return () => {
      setFullscreenMode(false);
    };
  }, [setFullscreenMode]);

  // Temporizador de inactividad de 10 segundos
  useEffect(() => {
    const resetTimer = () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }

      inactivityTimerRef.current = setTimeout(() => {
        if (!fullscreenMode) {
          setFullscreenMode(true);
          if (containerRef.current && !document.fullscreenElement) {
            void containerRef.current.requestFullscreen().catch(() => {});
          }
        }
      }, INACTIVITY_MS);
    };

    const handleUserActivity = (e: Event) => {
      if (e.type === 'mousemove') {
        const mouseEvt = e as MouseEvent;
        const dx = Math.abs(mouseEvt.clientX - lastMousePosRef.current.x);
        const dy = Math.abs(mouseEvt.clientY - lastMousePosRef.current.y);
        if (dx < 10 && dy < 10) return;
        lastMousePosRef.current = { x: mouseEvt.clientX, y: mouseEvt.clientY };
      }

      if (fullscreenMode) return;
      resetTimer();
    };

    const userActivityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    userActivityEvents.forEach((evt) =>
      window.addEventListener(evt, handleUserActivity, { passive: true }),
    );

    resetTimer();

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      userActivityEvents.forEach((evt) =>
        window.removeEventListener(evt, handleUserActivity),
      );
    };
  }, [fullscreenMode, setFullscreenMode]);

  // Recarga manual global de datos
  const handleReloadData = async () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => void r.update());
      });
    }
    await Promise.allSettled([reloadListados(), reloadAlmacenistas()]);
  };

  if (!canVer) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen py-20 gap-4 text-center bg-app-surface">
        <div className="w-14 h-14 rounded-full bg-danger/10 flex items-center justify-center">
          <Icon name="lock" size="lg" className="text-danger" />
        </div>
        <h2 className="text-lg font-semibold text-text-primary">Acceso restringido</h2>
        <p className="text-sm text-text-secondary max-w-sm">
          No tienes permisos para visualizar el módulo de proyección.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'w-full select-none space-y-2.5 transition-colors',
        fullscreenMode ? 'bg-app-surface' : '',
      )}
    >
      {/* ─── ENCABEZADO MULTIFUNCIÓN DE PROYECCIÓN (REACTIVO AL ACERCAR EL CURSOR) ─── */}
      <div
        onMouseEnter={() => setIsNavHovered(true)}
        onMouseLeave={() => setIsNavHovered(false)}
        className={cn(
          'relative overflow-hidden bg-app-surface border border-border rounded-xl shadow-2xs flex items-center justify-between gap-2 flex-wrap transition-all duration-200',
          isNavCompact ? 'px-2.5 py-1 opacity-85' : 'px-3 py-2 sm:px-4 sm:py-2.5 opacity-100',
        )}
      >
        {/* Barra superior de progreso de rotación automática */}
        {autoRotate && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-border/30 overflow-hidden">
            <div
              className="h-full bg-brand-primary transition-all duration-150 ease-linear"
              style={{ width: `${rotationProgress}%` }}
            />
          </div>
        )}

        {/* Lado izquierdo: Selector de módulos (Programas / Almacenistas) + Icono de rotación */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            className={cn(
              'flex items-center gap-1 bg-app-surface-muted/90 rounded-lg border border-border/70 transition-all duration-200',
              isNavCompact ? 'p-0.5' : 'p-1',
            )}
          >
            <button
              type="button"
              onClick={() => handleSelectTab('listados')}
              className={cn(
                'flex items-center gap-1.5 rounded-md font-black tracking-wide transition-all duration-200 select-none',
                isNavCompact
                  ? 'px-2 py-0.5 text-[11px]'
                  : 'px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs sm:text-sm',
                activeTab === 'listados'
                  ? 'bg-app-surface text-brand-primary shadow-2xs border border-brand-primary/40 cursor-default'
                  : 'text-text-muted hover:text-text-primary hover:bg-app-surface/60 cursor-pointer',
              )}
            >
              <Icon name="format_list_bulleted" size={isNavCompact ? '14px' : '16px'} />
              <span>PROGRAMAS</span>
              <span
                className={cn(
                  'rounded-full font-mono font-bold leading-tight transition-all duration-200',
                  isNavCompact ? 'px-1.5 py-0 text-[10px]' : 'px-1.5 py-0.5 text-[11px]',
                  activeTab === 'listados'
                    ? 'bg-brand-primary text-white'
                    : 'bg-cuadra-arena text-text-secondary border border-border/80',
                )}
              >
                {itemsListadosPendientes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('almacenistas')}
              className={cn(
                'flex items-center gap-1.5 rounded-md font-black tracking-wide transition-all duration-200 select-none',
                isNavCompact
                  ? 'px-2 py-0.5 text-[11px]'
                  : 'px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs sm:text-sm',
                activeTab === 'almacenistas'
                  ? 'bg-app-surface text-brand-primary shadow-2xs border border-brand-primary/40 cursor-default'
                  : 'text-text-muted hover:text-text-primary hover:bg-app-surface/60 cursor-pointer',
              )}
            >
              <Icon name="badge" size={isNavCompact ? '14px' : '16px'} />
              <span>ALMACENISTAS</span>
              <span
                className={cn(
                  'rounded-full font-mono font-bold leading-tight transition-all duration-200',
                  isNavCompact ? 'px-1.5 py-0 text-[10px]' : 'px-1.5 py-0.5 text-[11px]',
                  activeTab === 'almacenistas'
                    ? 'bg-brand-primary text-white'
                    : 'bg-cuadra-arena text-text-secondary border border-border/80',
                )}
              >
                {almacenistas.length}
              </span>
            </button>
          </div>

          {/* Botón de Rotación Automática (Solo icono girando) */}
          <button
            type="button"
            onClick={() => setAutoRotate((prev) => !prev)}
            className={cn(
              'rounded-lg border flex items-center justify-center transition-all duration-200 cursor-pointer select-none',
              isNavCompact ? 'h-6 w-6' : 'h-8 w-8',
              autoRotate
                ? 'bg-brand-primary/10 border-brand-primary/35 text-brand-primary'
                : 'bg-app-surface border-border text-text-muted hover:text-text-primary',
            )}
            title={
              autoRotate
                ? 'Alternancia automática activa (clic para pausar)'
                : 'Alternancia automática en pausa (clic para reanudar)'
            }
          >
            <Icon
              name={autoRotate ? 'autorenew' : 'pause'}
              size={isNavCompact ? '14px' : '16px'}
              className={cn(autoRotate && 'animate-spin')}
              style={autoRotate ? { animationDuration: '5s' } : undefined}
            />
          </button>
        </div>

        {/* Lado derecho: Reloj digital + Acciones de proyección */}
        <div className="flex items-center gap-2 ml-auto">
          {/* Reloj Digital */}
          <div className="flex flex-col items-end text-right leading-tight">
            <span
              className={cn(
                'font-bold font-mono text-text-primary tracking-wide transition-all duration-200',
                isNavCompact ? 'text-[11px]' : 'text-xs sm:text-sm',
              )}
            >
              {timeString}
            </span>
            {!isNavCompact && (
              <span className="text-[10px] text-text-muted capitalize">
                {dateString}
              </span>
            )}
          </div>

          {/* Botón de Recarga / Sincronización */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReloadData}
            className={cn(
              'p-0 border-border bg-app-surface hover:bg-app-surface-muted/60 text-text-primary shadow-2xs group transition-all duration-200',
              isNavCompact ? 'h-6 w-6' : 'h-8 w-8',
            )}
            title="Sincronizar y forzar actualización"
          >
            <Icon
              name="refresh"
              size={isNavCompact ? '14px' : '16px'}
              className="text-text-secondary group-hover:text-text-primary group-hover:rotate-180 transition-transform duration-500"
            />
          </Button>

          {/* Botón de Pantalla Completa */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
            className={cn(
              'font-semibold gap-1 border-border bg-app-surface hover:bg-app-surface-muted/60 text-text-primary shadow-2xs cursor-pointer transition-all duration-200',
              isNavCompact ? 'h-6 px-2 text-[11px]' : 'h-8 px-2.5 text-xs',
              fullscreenMode && 'border-brand-primary/40 text-brand-primary',
            )}
            title={
              fullscreenMode
                ? 'Salir de pantalla completa (Esc)'
                : 'Maximizar a pantalla completa para proyectar'
            }
          >
            <Icon
              name={fullscreenMode ? 'fullscreen_exit' : 'fullscreen'}
              size={isNavCompact ? '14px' : '16px'}
              className="text-brand-primary"
            />
            {!isNavCompact && (
              <span className="hidden sm:inline">
                {fullscreenMode ? 'Salir' : 'Pantalla Completa'}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* ─── TABLERO SEGÚN PESTAÑA ACTIVA ─── */}
      <div key={activeTab} className="animate-in fade-in duration-300">
        {activeTab === 'listados' ? (
          <div className="space-y-3">
            {/* Alerta de no clasificados si correspondiera */}
            {listadosNoClasificados.length > 0 && !isLoadingListados && (
              <div className="p-2.5 bg-warning-subtle border border-warning/30 rounded-xl text-xs text-warning-text flex items-center gap-2">
                <Icon name="warning" size="xs" className="shrink-0" />
                <span>
                  {listadosNoClasificados.length} listado(s) tienen línea sin área asignada (
                  {listadosNoClasificados.map((i) => i.lineaProduccion.codigo).join(', ')}).
                </span>
              </div>
            )}

            {/* Error de conexión */}
            {errorListados && !isLoadingListados && (
              <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg text-xs text-danger font-medium flex items-center gap-2">
                <Icon name="error" size="xs" />
                {errorListados}
              </div>
            )}

            {/* Tablero Paralelo Oficial de Listados (BOTA | ACCESORIOS) */}
            <ListadosPendientesParalelaTable
              botaItems={listadosBota}
              accesoriosItems={listadosAccesorios}
              formatFecha={formatFecha}
              isLoading={isLoadingListados}
              allowSelection={false}
              hideActions={true}
              compact={Math.max(listadosBota.length, listadosAccesorios.length) > 18}
              highlightedListadoId={highlightedListadosIds}
              entregandoListadoId={entregandoListadosIds}
              descontandoListadoId={descontandoListadosIds}
              emptyMessage="Todos los listados completados"
            />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Error de conexión */}
            {(errorListados || errorAlmacenistas) && !isLoadingListados && !isLoadingAlmacenistas && (
              <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg text-xs text-danger font-medium flex items-center gap-2">
                <Icon name="error" size="xs" />
                {errorListados || errorAlmacenistas}
              </div>
            )}

            {/* Tabla Paralela Agrupada por Almacenista (Pendiente hasta Entrega Afectada) */}
            <ListadosAlmacenistasGrid
              almacenistas={almacenistas}
              listadosPendientes={itemsListadosPendientes}
              formatFecha={formatFecha}
              isLoading={isLoadingListados || isLoadingAlmacenistas}
              highlightedIds={highlightedListadosIds}
              entregandoIds={entregandoListadosIds}
              descontandoIds={descontandoListadosIds}
            />
          </div>
        )}
      </div>
    </div>
  );
}
