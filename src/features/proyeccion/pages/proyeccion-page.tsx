import { useState, useMemo, useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';
import { resolveAssetUrl } from '@/lib/utils/asset-url';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { useLayoutUI } from '@/layouts/use-layout-ui';

// Listados y Almacenistas
import { useListados } from '@/features/listados/hooks/use-listados';
import { useLineasProduccion } from '@/features/listados/hooks/use-lineas-produccion';
import { useAlmacenistas } from '@/features/listados/hooks/use-almacenistas';
import { ListadosPendientesParalelaTable } from '@/features/listados/components/listados-pendientes-paralela-table';
import { ListadosAlmacenistasGrid } from '@/features/listados/components/listados-almacenistas-grid';
import { clasificarListadosPorArea } from '@/features/listados/utils/classify-listados';
import { usersApi } from '@/features/users/api/users-api';
import type { UserBirthdayItem } from '@/features/users/types/users.types';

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
const ROTATION_INTERVAL_MS = 18 * 1000; // 18 segundos por vista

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
  const currentMonth = currentTime.getMonth();
  const currentYear = currentTime.getFullYear();
  const currentDay = currentTime.getDate();
  const birthdayMonthTitle = currentTime
    .toLocaleDateString('es-MX', { month: 'long' })
    .toLocaleUpperCase('es-MX');

  const [birthdayUsers, setBirthdayUsers] = useState<UserBirthdayItem[]>([]);
  const [isLoadingBirthdays, setIsLoadingBirthdays] = useState(true);
  const [birthdayError, setBirthdayError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadBirthdays = async () => {
      setIsLoadingBirthdays(true);
      try {
        const response = await usersApi.getBirthdays();
        if (!cancelled) {
          if (response.success && response.data) {
            setBirthdayUsers(response.data);
            setBirthdayError(null);
          } else {
            setBirthdayError(response.message || 'No se pudieron cargar los cumpleaños');
          }
        }
      } catch (error) {
        if (!cancelled) {
          setBirthdayError(error instanceof Error ? error.message : 'No se pudieron cargar los cumpleaños');
        }
      } finally {
        if (!cancelled) setIsLoadingBirthdays(false);
      }
    };
    void loadBirthdays();
    return () => { cancelled = true; };
  }, [currentMonth, currentYear]);

  const birthdaysThisMonth = useMemo(() =>
    birthdayUsers
      .filter((user) => {
        const [, birthMonth, birthDay] = user.fechaDeNacimiento.slice(0, 10).split('-').map(Number);
        const birthdayDay = birthDay === 29 && currentMonth === 1 && new Date(currentYear, 1, 29).getMonth() !== 1
          ? 28
          : birthDay;
        return birthMonth === currentMonth + 1 && birthdayDay > 0;
      })
      .sort((a, b) => {
        const dateA = a.fechaDeNacimiento.slice(0, 10);
        const dateB = b.fechaDeNacimiento.slice(0, 10);
        const rawDayA = Number(dateA.slice(8, 10));
        const rawDayB = Number(dateB.slice(8, 10));
        const dayA = rawDayA === 29 && currentMonth === 1 && new Date(currentYear, 1, 29).getMonth() !== 1 ? 28 : rawDayA;
        const dayB = rawDayB === 29 && currentMonth === 1 && new Date(currentYear, 1, 29).getMonth() !== 1 ? 28 : rawDayB;
        return dayA - dayB || a.nombre.localeCompare(b.nombre, 'es');
      }),
  [birthdayUsers, currentMonth, currentYear]);

  const birthdayGroups = useMemo(() => {
    const groups = new Map<number, UserBirthdayItem[]>();
    birthdaysThisMonth.forEach((user) => {
      const rawDay = Number(user.fechaDeNacimiento.slice(8, 10));
      const day = rawDay === 29 && currentMonth === 1 && new Date(currentYear, 1, 29).getMonth() !== 1
        ? 28
        : rawDay;
      groups.set(day, [...(groups.get(day) ?? []), user]);
    });
    return [...groups.entries()].map(([day, people]) => ({ day, people }));
  }, [birthdaysThisMonth, currentMonth, currentYear]);
  const todaysBirthdayGroup = birthdayGroups.find((group) => group.day === currentDay);
  const upcomingBirthdayGroups = birthdayGroups.filter((group) => group.day !== currentDay);

  // ─── Datos de Listados Pendientes ───────────────────────────────────────────
  const {
    items: itemsListados,
    isLoading: isLoadingListados,
    error: errorListados,
    contadores: contadoresListados,
    contadoresLoading: isLoadingContadoresListados,
    contadoresError: errorContadoresListados,
    reloadListados,
    highlightedIds: highlightedListadosIds,
    entregandoIds: entregandoListadosIds,
    descontandoIds: descontandoListadosIds,
  } = useListados({
    fixedEstado: 'PENDIENTE,SEPARADO,ENTREGADO_A_PRODUCCION',
    modoGlobal: true,
    customLimit: 1000,
    vistaContador: 'PROYECCION',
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
  const birthdayProjectionFullscreen = fullscreenMode && activeTab === 'cumpleaños';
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
      setActiveTab((prev) => {
        const tabs: ModuloProyeccion[] = birthdaysThisMonth.length > 0
          ? ['listados', 'almacenistas', 'cumpleaños']
          : ['listados', 'almacenistas'];
        const index = tabs.indexOf(prev);
        return tabs[(index + 1) % tabs.length]!;
      });
      setRotationProgress(0);
    }, ROTATION_INTERVAL_MS);

    return () => {
      clearInterval(tickInterval);
      clearTimeout(switchTimeout);
    };
  }, [autoRotate, activeTab, birthdaysThisMonth.length]);

  const handleSelectTab = (tab: ModuloProyeccion) => {
    setActiveTab(tab);
    setRotationProgress(0);
  };

  // ─── Modo Pantalla Completa, Nav Reactivo & Detección de Inactividad ────────
  const containerRef = useRef<HTMLDivElement>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // La navegación conserva el mismo alto mientras la proyección está activa.
  const isNavCompact = fullscreenMode;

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
    const [birthdaysResponse] = await Promise.allSettled([
      usersApi.getBirthdays(),
      reloadListados(),
      reloadAlmacenistas(),
    ]);
    if (birthdaysResponse.status === 'fulfilled' && birthdaysResponse.value.success && birthdaysResponse.value.data) {
      setBirthdayUsers(birthdaysResponse.value.data);
    }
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
        'w-full select-none transition-colors',
        birthdayProjectionFullscreen ? 'projection-birthday-fullscreen' : 'space-y-2.5',
        fullscreenMode && !birthdayProjectionFullscreen
          ? 'bg-app-surface h-dvh overflow-y-auto custom-scrollbar p-2 sm:p-4'
          : '',
      )}
    >
      {/* ─── ENCABEZADO MULTIFUNCIÓN DE PROYECCIÓN (REACTIVO AL ACERCAR EL CURSOR) ─── */}
      <div
        className={cn(
          'sticky top-0 z-40 overflow-hidden bg-app-surface/95 backdrop-blur-md border border-border rounded-xl shadow-sm flex items-center justify-between gap-2 flex-wrap transition-colors duration-200',
          isNavCompact ? 'px-2.5 py-1 opacity-85' : 'px-3 py-2 sm:px-4 sm:py-2.5 opacity-100',
          birthdayProjectionFullscreen && 'shrink-0',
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

        {/* Selector de vistas de Proyección y control de rotación */}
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

            <button
              type="button"
              onClick={() => handleSelectTab('cumpleaños')}
              className={cn(
                'flex items-center gap-1.5 rounded-md font-black tracking-wide transition-all duration-200 select-none',
                isNavCompact
                  ? 'px-2 py-0.5 text-[11px]'
                  : 'px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs sm:text-sm',
                activeTab === 'cumpleaños'
                  ? 'bg-app-surface text-brand-primary shadow-2xs border border-brand-primary/40 cursor-default'
                  : 'text-text-muted hover:text-text-primary hover:bg-app-surface/60 cursor-pointer',
              )}
            >
              <Icon name="cake" size={isNavCompact ? '14px' : '16px'} />
              <span>CUMPLEAÑOS</span>
              <span
                className={cn(
                  'rounded-full font-mono font-bold leading-tight transition-all duration-200',
                  isNavCompact ? 'px-1.5 py-0 text-[10px]' : 'px-1.5 py-0.5 text-[11px]',
                  activeTab === 'cumpleaños'
                    ? 'bg-brand-primary text-white'
                    : 'bg-cuadra-arena text-text-secondary border border-border/80',
                )}
              >
                {isLoadingBirthdays ? '…' : birthdaysThisMonth.length}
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
      <div
        key={activeTab}
        className={cn(
          'animate-in fade-in duration-300',
          birthdayProjectionFullscreen && 'flex flex-col min-h-0 flex-1 overflow-hidden',
        )}
      >
        {activeTab === 'cumpleaños' ? (
          <section className={cn(
            'relative overflow-hidden rounded-3xl border border-brand-primary/15 bg-app-surface shadow-sm',
            birthdayProjectionFullscreen ? 'projection-birthday-fullscreen-panel min-h-0 flex-1' : 'p-5 sm:p-8 lg:p-10',
          )}>
            <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-primary/5 blur-3xl" />
            <div className={cn(
              'relative w-full',
              birthdayProjectionFullscreen && 'projection-birthday-fullscreen-inner max-w-none',
            )}>
              <header className={cn(
                'flex flex-wrap items-end justify-between gap-5 border-b border-border/70',
                birthdayProjectionFullscreen ? 'projection-birthday-header' : 'mb-8 pb-6 sm:mb-10 sm:pb-8',
              )}>
                <div>
                  <p className="mb-1 font-interfaz text-sm font-bold tracking-[0.22em] text-brand-secondary">Pieles</p>
                  <h1 className={cn(
                    'fuente-titulos leading-none text-text-primary',
                    birthdayProjectionFullscreen ? 'projection-birthday-title' : 'text-3xl sm:text-4xl lg:text-5xl',
                  )}>
                    CUMPLEAÑEROS {birthdayMonthTitle} {currentYear}
                  </h1>
                </div>
                <div className="birthday-cake flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-primary text-white shadow-md sm:h-16 sm:w-16">
                  <Icon name="cake" size="30px" />
                </div>
              </header>

              <div className={cn(
                'relative',
                birthdayProjectionFullscreen && 'projection-birthday-content',
              )}>
                {birthdayError ? (
                  <div role="alert" className="rounded-2xl border border-danger/20 bg-danger/10 p-5 text-base text-danger">{birthdayError}</div>
                ) : isLoadingBirthdays ? (
                  <div className={cn(
                    'grid gap-5 lg:gap-6',
                    birthdayProjectionFullscreen ? 'projection-birthday-grid' : 'grid-cols-1 lg:grid-cols-2',
                  )} aria-label="Cargando cumpleaños">
                    {[0, 1, 2, 3].map((item) => <div key={item} className="h-36 animate-pulse rounded-2xl bg-app-surface-muted" />)}
                  </div>
                ) : birthdaysThisMonth.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border bg-app-surface-muted/50 px-5 py-16 text-center text-text-secondary sm:py-20">
                    <Icon name="event_busy" size="40px" className="mb-3 text-text-muted" />
                    <p className="text-lg font-semibold">No hay cumpleaños este mes</p>
                  </div>
                ) : (
                  <div className={cn(
                    'grid gap-4 lg:gap-5',
                    birthdayProjectionFullscreen
                      ? 'projection-birthday-grid'
                      : !todaysBirthdayGroup && upcomingBirthdayGroups.length === 1
                        ? 'grid-cols-1 max-w-3xl mx-auto'
                        : !todaysBirthdayGroup && upcomingBirthdayGroups.length === 2
                          ? 'grid-cols-1 lg:grid-cols-2'
                          : 'grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3',
                  )}>
                    {todaysBirthdayGroup && (
                      <article className={cn(
                        'birthday-today relative isolate col-span-full overflow-hidden rounded-3xl border border-brand-primary/20 bg-gradient-to-br from-brand-primary/10 via-app-surface to-warning-subtle shadow-md',
                        birthdayProjectionFullscreen ? 'projection-birthday-today' : 'p-5 sm:p-8 lg:p-10',
                      )}>
                        <div className="birthday-confetti" aria-hidden="true">
                          {Array.from({ length: 28 }, (_, i) => (
                            <span
                              key={i}
                              style={{
                                left: `${(i * 37 + 3) % 100}%`,
                                animationDuration: `${3.6 + (i % 5) * 0.5}s`,
                                animationDelay: `-${(i * 0.73) % 5}s`,
                              }}
                            />
                          ))}
                        </div>
                        <div className="birthday-balloons" aria-hidden="true">
                          <span /><span /><span /><span /><span />
                        </div>
                        <div className="relative z-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center sm:gap-6">
                          <span className="birthday-badge inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-brand-primary px-4 py-2 text-sm font-black tracking-[0.16em] text-white shadow-sm">
                            <Icon name="celebration" size="16px" /> HOY
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
                            <div className="flex max-w-full shrink-0 flex-wrap items-center gap-3 py-1" aria-label="Fotos de quienes cumplen años hoy">
                              {todaysBirthdayGroup.people.map((person, index) => (
                                <div
                                  key={person.id}
                                  title={person.nombre}
                                  className="birthday-photo flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-app-surface text-xl font-bold text-brand-primary shadow-lg sm:h-24 sm:w-24"
                                  style={{ animationDelay: `${300 + index * 180}ms, ${1100 + index * 400}ms, ${1100 + index * 400}ms` }}
                                >
                                  {person.fotoUrl ? <img src={resolveAssetUrl(person.fotoUrl) ?? ''} alt="" className="h-full w-full object-cover" /> : <span>{person.nombre.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>}
                                </div>
                              ))}
                            </div>
                            <ul className="min-w-0 space-y-1.5 text-base font-bold leading-snug text-text-primary sm:text-lg">
                              {todaysBirthdayGroup.people.map((person, index) => (
                                <li key={person.id} className="birthday-name break-words" style={{ animationDelay: `${500 + index * 180}ms` }}>{person.nombre}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-brand-primary/15 bg-white/85 px-5 py-2.5 shadow-sm sm:flex-col sm:gap-0 sm:px-7 sm:py-3">
                            <span className={cn('birthday-day fuente-titulos leading-none text-brand-primary', birthdayProjectionFullscreen ? 'text-6xl sm:text-8xl' : 'text-5xl sm:text-7xl')}>{todaysBirthdayGroup.day}</span>
                            <span className="text-xs font-black tracking-[0.18em] text-brand-secondary sm:mt-1 sm:text-sm">{birthdayMonthTitle}</span>
                          </div>
                        </div>
                      </article>
                    )}

                    {upcomingBirthdayGroups.map((group, groupIndex) => {
                      const isFewCards = !todaysBirthdayGroup && upcomingBirthdayGroups.length <= 2;
                      const isMediumCards = !todaysBirthdayGroup && !isFewCards && upcomingBirthdayGroups.length <= 4;

                      return (
                        <article
                          key={group.day}
                          className={cn(
                            'birthday-card flex items-center gap-4 rounded-2xl border border-border/80 bg-app-surface-muted/35 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-brand-primary/35 hover:bg-app-surface-muted/70 hover:shadow-md sm:gap-6',
                            birthdayProjectionFullscreen && !isFewCards
                              ? 'projection-birthday-group'
                              : isFewCards
                                ? 'min-h-52 p-6 sm:p-8'
                                : isMediumCards
                                  ? 'min-h-40 p-5 sm:p-6'
                                  : 'min-h-32 p-4 sm:p-5',
                          )}
                          style={{ animationDelay: `${200 + Math.min(groupIndex, 10) * 90}ms` }}
                        >
                          <div
                            className={cn(
                              'flex shrink-0 flex-col items-center justify-center border-r border-border text-center',
                              isFewCards ? 'pr-6 sm:pr-8' : 'pr-4 sm:pr-5',
                            )}
                          >
                            <span
                              className={cn(
                                'fuente-titulos leading-none text-brand-primary',
                                isFewCards
                                  ? 'text-7xl sm:text-8xl'
                                  : isMediumCards
                                    ? 'text-6xl sm:text-7xl'
                                    : 'text-5xl sm:text-6xl',
                              )}
                            >
                              {group.day}
                            </span>
                            <span
                              className={cn(
                                'mt-1 font-black uppercase tracking-widest text-brand-secondary',
                                isFewCards ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs',
                              )}
                            >
                              {birthdayMonthTitle}
                            </span>
                          </div>
                          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3">
                            {group.people.map((person) => (
                              <div key={person.id} className={cn('flex min-w-0 items-center', isFewCards ? 'gap-5' : 'gap-3.5')}>
                                <div
                                  className={cn(
                                    'flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-brand-primary/10 font-bold text-brand-primary shadow-md',
                                    isFewCards
                                      ? 'h-28 w-28 text-3xl sm:h-36 sm:w-36'
                                      : isMediumCards
                                        ? 'h-20 w-20 text-2xl sm:h-24 sm:w-24'
                                        : 'h-16 w-16 text-lg sm:h-20 sm:w-20',
                                  )}
                                >
                                  {person.fotoUrl ? (
                                    <img src={resolveAssetUrl(person.fotoUrl) ?? ''} alt="" className="h-full w-full object-cover" />
                                  ) : (
                                    <span>
                                      {person.nombre
                                        .split(/\s+/)
                                        .slice(0, 2)
                                        .map((part) => part[0])
                                        .join('')
                                        .toUpperCase()}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={cn(
                                    'min-w-0 whitespace-normal font-bold leading-snug text-text-primary',
                                    isFewCards
                                      ? 'text-xl sm:text-2xl'
                                      : isMediumCards
                                        ? 'text-base sm:text-lg'
                                        : 'text-sm sm:text-base',
                                  )}
                                >
                                  {person.nombre}
                                </p>
                              </div>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        ) : activeTab === 'listados' ? (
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
              contadores={contadoresListados}
              contadoresLoading={isLoadingContadoresListados}
              contadoresError={errorContadoresListados}
              showPorcentajes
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