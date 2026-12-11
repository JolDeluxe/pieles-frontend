import { useState, useEffect, type ReactNode } from 'react';
import { Modal, ModalHeader, ModalBody, ModalFooter } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Spinner } from '@/components/ui/spinner';
import { Skeleton } from '@/components/ui/skeleton';
import { FrenteStatusBadge } from '@/components/ui/status-badge';
import { TIPO_FRENTE_CONFIG } from '@/config/status-config';
import { PERMISOS } from '@/config/permissions';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { cn } from '@/lib/utils/cn';
import { listadosApi } from '../api/listados-api';
import { canOperateListadoFrente } from '../utils/classify-listados';
import type { ListadoItem, TipoFrenteMaterial } from '../types/listados.types';

export interface ListadoDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  listado: ListadoItem | null;
  onEdit?: (listado: ListadoItem) => void;
  onRequestRetroceder?: (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => void;
  onRequestCancelar?: (listado: ListadoItem) => void;
  onListadoUpdated?: (listado: ListadoItem, meta?: { accion?: 'separar' | 'entregar' | 'descontar'; tipoFrente?: TipoFrenteMaterial }) => void;
  allowSeparar?: boolean;
  allowOperar?: boolean;
}

/**
 * Formatea una fecha ISO o YYYY-MM-DD en dd/mm/aaaa sin transformaciones de timezone.
 */
function formatFechaLocal(fechaStr?: string | null): string {
  if (!fechaStr) return '—';
  const solo = typeof fechaStr === 'string' ? (fechaStr.includes('T') ? fechaStr.slice(0, 10) : fechaStr) : '';
  const [year, month, day] = solo.split('-');
  if (!year || !month || !day) return String(fechaStr);
  return `${day}/${month}/${year}`;
}

/**
 * Retorna true si el timestamp corresponde a un registro histórico (medianoche pura UTC o sin hora explícita).
 */
function isTimestampHistorico(isoStr?: string | null): boolean {
  if (!isoStr) return false;
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return false;
    return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  } catch {
    return false;
  }
}

const SHORT_FRENTE_STATUS_LABELS: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  SEPARADO: 'Entrega Afectada',
  ENTREGADO: 'Regreso de Material',
  DESCONTADO: 'Descontado de Sistema',
};

function formatTimestampParts(isoStr?: string | null): { fecha: string; hora: string | null } | null {
  if (!isoStr) return null;
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return { fecha: String(isoStr), hora: null };
    const fecha = d.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const isMidnightUtc = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
    if (isMidnightUtc) {
      return { fecha, hora: null };
    }
    const hora = d.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return { fecha, hora };
  } catch {
    return { fecha: String(isoStr), hora: null };
  }
}

export function ListadoDetailModal({
  isOpen,
  onClose,
  listado,
  onEdit: _onEdit,
  onRequestRetroceder,
  onRequestCancelar: _onRequestCancelar,
  onListadoUpdated,
  allowSeparar = true,
  allowOperar = true,
}: ListadoDetailModalProps): ReactNode {
  const { user, rol, can } = usePermissions();
  const canViewActivity = rol === 'ADMIN' || rol === 'SUPER_ADMIN';

  const [detalle, setDetalle] = useState<ListadoItem | null>(null);
  const [isLoadingDetalle, setIsLoadingDetalle] = useState<boolean>(false);
  const [errorDetalle, setErrorDetalle] = useState<string | null>(null);
  const [operatingFrente, setOperatingFrente] = useState<TipoFrenteMaterial | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmInlineAction, setConfirmInlineAction] = useState<{
    tipoFrente: TipoFrenteMaterial;
    accion: 'separar' | 'entregar' | 'descontar';
  } | null>(null);

  // Cargar detalle completo (con frentes e historialEstados) al abrir
  useEffect(() => {
    if (!isOpen || !listado) {
      setDetalle(null);
      setErrorDetalle(null);
      setOperatingFrente(null);
      setFeedback(null);
      setConfirmInlineAction(null);
      return;
    }

    let cancelled = false;

    const fetchDetalle = async () => {
      setIsLoadingDetalle(true);
      setErrorDetalle(null);
      try {
        const res = await listadosApi.getListadoById(listado.id);
        if (!cancelled) {
          if (res.success && res.data) {
            setDetalle(res.data);
          } else {
            setErrorDetalle(res.message || 'Error al obtener el detalle del listado.');
            setDetalle(listado);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Error inesperado al cargar el detalle.';
          setErrorDetalle(msg);
          setDetalle(listado);
        }
      } finally {
        if (!cancelled) setIsLoadingDetalle(false);
      }
    };

    fetchDetalle();

    return () => {
      cancelled = true;
    };
  }, [isOpen, listado]);

  if (!listado) return null;

  const data = detalle ?? listado;

  const formatFechaHoraActividad = (timestamp?: string | null) => {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return timestamp;
    return `${date.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}`;
  };

  const canSeparar = Boolean(allowOperar) && Boolean(allowSeparar) && can(PERMISOS.LISTADO_SEPARAR);
  const canEntregar = Boolean(allowOperar) && can(PERMISOS.LISTADO_ENTREGAR);
  const isAdminRole = rol === 'ADMIN' || rol === 'SUPER_ADMIN';
  const canRetroceder = isAdminRole && Boolean(allowOperar) && can(PERMISOS.LISTADO_RETROCEDER);
  const canDescontar = Boolean(allowOperar) && can(PERMISOS.LISTADO_DESCONTAR);

  const handleSepararFrente = async (tipoFrente: TipoFrenteMaterial) => {
    setOperatingFrente(tipoFrente);
    setFeedback(null);
    try {
      const res = await listadosApi.separar(data.id, tipoFrente);
      if (res.success && res.data) {
        setDetalle(res.data);
        setFeedback({
          type: 'success',
          message: `${TIPO_FRENTE_CONFIG[tipoFrente].nombre} separados correctamente.`,
        });
        onListadoUpdated?.(res.data, { accion: 'separar', tipoFrente });
      } else {
        setFeedback({
          type: 'error',
          message: res.message || `Error al separar ${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al separar.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setOperatingFrente(null);
    }
  };

  const handleEntregarFrente = async (tipoFrente: TipoFrenteMaterial) => {
    setOperatingFrente(tipoFrente);
    setFeedback(null);
    try {
      const res = await listadosApi.entregar(data.id, tipoFrente);
      if (res.success && res.data) {
        setDetalle(res.data);
        setFeedback({
          type: 'success',
          message: `${TIPO_FRENTE_CONFIG[tipoFrente].nombre} entregados a producción.`,
        });
        onListadoUpdated?.(res.data, { accion: 'entregar', tipoFrente });
      } else {
        setFeedback({
          type: 'error',
          message: res.message || `Error al entregar ${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al entregar.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setOperatingFrente(null);
    }
  };

  const handleDescontarFrente = async (tipoFrente: TipoFrenteMaterial) => {
    setOperatingFrente(tipoFrente);
    setFeedback(null);
    try {
      const res = await listadosApi.descontar(data.id, tipoFrente);
      if (res.success && res.data) {
        setDetalle(res.data);
        setFeedback({
          type: 'success',
          message: `${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente} descontado en sistema.`,
        });
        onListadoUpdated?.(res.data, { accion: 'descontar', tipoFrente });
      } else {
        setFeedback({
          type: 'error',
          message: res.message || `Error al descontar ${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al descontar.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setOperatingFrente(null);
    }
  };

  const handleRetrocederFrente = (tipoFrente: TipoFrenteMaterial) => {
    if (onRequestRetroceder) {
      onRequestRetroceder(data, tipoFrente);
    }
  };

  const frentes = data.frentes ?? [];
  // En Almacén de Pieles solo hay 1 proceso por programa; si por datos previos hubiese más de 1, tomamos el principal
  const frentesVisibles = frentes.length > 1 ? [frentes[0]] : frentes;
  const isThreeColumns = false;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className={isThreeColumns ? 'max-w-2xl md:max-w-4xl xl:max-w-5xl' : 'max-w-2xl sm:max-w-3xl'}
    >
      <ModalHeader title="Detalle del Programa" onClose={onClose} />
      <ModalBody className="space-y-4 p-5 sm:p-6 max-h-[80vh] overflow-y-auto custom-scrollbar">
        {/* ─── Encabezado Limpio del Programa ─────────────────────────────── */}
        <div className="p-4 rounded-xl bg-app-surface border border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono font-black text-xl text-text-primary tracking-tight">
                {data.numeroListado}
              </span>
            </div>
            <div className="text-xs text-text-secondary flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-text-primary">{data.lineaProduccion?.nombre || 'Sin línea'}</span>
              {data.lineaProduccion?.area && (
                <span className="text-3xs uppercase font-extrabold text-text-muted">
                  ({data.lineaProduccion.area})
                </span>
              )}
              <span className="text-border">•</span>
              <span>{data.departamento?.nombre || 'Sin depto'}</span>
            </div>
          </div>

          <div className="sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50 text-xs">
            <span className="text-3xs uppercase tracking-wider text-text-muted font-medium block">
              Fecha requerida
            </span>
            <span className="font-medium text-text-secondary inline-flex items-center gap-1">
              {formatFechaLocal(data.fechaRequerida)}
              {rol === 'AUDITOR' && data.fechaRequeridaBloqueada && (
                <span
                  className="inline-flex items-center gap-0.5 rounded bg-app-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-text-muted"
                  title="Ya no se podrá realizar el cambio de fecha."
                >
                  <Icon name="lock" size="10px" />
                  Fecha bloqueada
                </span>
              )}
            </span>
          </div>
        </div>

        {/* ─── Feedback de Operación Inline ────────────────────────────── */}
        {errorDetalle && (
          <div className="p-3 rounded-lg border border-danger/30 bg-danger/10 text-danger text-xs flex items-center gap-2">
            <Icon name="error" size="xs" />
            <span>{errorDetalle}</span>
          </div>
        )}

        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-success-subtle border-success/30 text-success-text'
                : 'bg-danger/10 border-danger/30 text-danger'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <Icon name={feedback.type === 'success' ? 'check_circle' : 'error'} size="xs" />
              <span>{feedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-70 hover:opacity-100 p-0.5 cursor-pointer"
            >
              <Icon name="close" size="xs" />
            </button>
          </div>
        )}

        {/* ─── ESTADO OPERATIVO DEL PROGRAMA ────────────────────── */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between border-b border-border/70 pb-2">
            <h4 className="text-xs font-bold text-text-primary uppercase tracking-wider">
              Estado del Programa
            </h4>
          </div>

          {isLoadingDetalle ? (
            <div className={`grid grid-cols-1 ${frentesVisibles.length >= 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2'} gap-3 py-2`}>
              <div className="p-4 rounded-xl border border-border bg-app-surface space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border/50">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <div className="grid grid-cols-3 gap-2 py-2 px-2.5 rounded-lg bg-app-surface-muted/60">
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                </div>
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
              <div className="p-4 rounded-xl border border-border bg-app-surface space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border/50">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <div className="grid grid-cols-3 gap-2 py-2 px-2.5 rounded-lg bg-app-surface-muted/60">
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                </div>
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
            </div>
          ) : frentesVisibles.length === 0 ? (
            <div className="p-5 rounded-xl bg-app-surface border border-dashed border-border text-center text-xs text-text-muted">
              No hay materiales asignados para mostrar.
            </div>
          ) : (
            <div
              className={cn(
                'grid grid-cols-1 gap-3',
                frentesVisibles.length === 1 && 'max-w-md mx-auto w-full',
                frentesVisibles.length === 2 && 'sm:grid-cols-2',
                frentesVisibles.length >= 3 && 'md:grid-cols-3',
              )}
            >
              {frentesVisibles.map((frente) => {
                const isOperating = operatingFrente === frente.tipoFrente;
                const canUserOperateSeparar = canSeparar && canOperateListadoFrente(user, frente.tipoFrente, 'almacen');
                const canUserOperateEntregar = canEntregar && canOperateListadoFrente(user, frente.tipoFrente, 'almacen');
                const canUserOperateDescontar = canDescontar && canOperateListadoFrente(user, frente.tipoFrente, 'auditoria');
                const canUserOperateRetroceder = canRetroceder && canOperateListadoFrente(user, frente.tipoFrente, 'almacen');

                return (
                  <div
                    key={frente.id}
                    className={`p-3 rounded-xl border shadow-2xs flex flex-col justify-between space-y-2.5 transition-colors ${
                      frente.estado === 'DESCONTADO'
                        ? 'border-purple-200 dark:border-purple-800/40 bg-purple-50/30 dark:bg-purple-950/10'
                        : frente.estado === 'ENTREGADO'
                        ? 'border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/30 dark:bg-emerald-950/10'
                        : frente.estado === 'SEPARADO'
                        ? 'border-amber-200 dark:border-amber-800/40 bg-amber-50/30 dark:bg-amber-950/10'
                        : 'border-border bg-app-surface'
                    }`}
                  >
                    {/* Header del frente: Nombre y Badge de Estado */}
                    <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                      <span className="font-extrabold text-xs sm:text-sm text-text-primary truncate">
                        {data.numeroListado} - {data.lineaProduccion?.nombre}
                      </span>
                      <FrenteStatusBadge
                        estado={frente.estado}
                        label={SHORT_FRENTE_STATUS_LABELS[frente.estado] ?? frente.estado}
                        className="shrink-0 text-[11px] px-2 py-0.5"
                      />
                    </div>

                    {/* Trazabilidad: 3 columnas optimizadas para que fecha y hora se lean completas sin cortarse */}
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2 py-2 px-2 sm:px-2.5 rounded-lg bg-app-surface-muted/60 border border-border/50 text-[11px]">
                      {/* 1. ENTREGA AFECTADA (Naranja cuando es el estado actual) */}
                      <div className="min-w-0 flex flex-col">
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider mb-0.5 ${
                            frente.estado === 'SEPARADO'
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-text-muted'
                          }`}
                        >
                          Entrega Afectada
                        </span>
                        {(() => {
                          const parts = formatTimestampParts(frente.fechaSeparado);
                          if (!parts) {
                            return <span className="text-text-muted/40 font-bold text-[10px] block">—</span>;
                          }
                          const userLabel = frente.separadoPor && !isTimestampHistorico(frente.fechaSeparado)
                            ? (frente.separadoPor.nombre || frente.separadoPor.usuario)
                            : null;
                          return (
                            <div title={`${parts.fecha}${parts.hora ? ` ${parts.hora}` : ''}${userLabel ? ` - ${userLabel}` : ''}`}>
                              <span
                                className={`text-[10px] leading-tight block ${
                                  frente.estado === 'SEPARADO'
                                    ? 'font-bold text-orange-600 dark:text-orange-400'
                                    : 'font-semibold text-text-primary'
                                }`}
                              >
                                {parts.fecha}
                              </span>
                              {parts.hora && (
                                <span
                                  className={`text-[9px] leading-tight block mt-0.5 ${
                                    frente.estado === 'SEPARADO'
                                      ? 'text-orange-600/80 dark:text-orange-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {parts.hora}
                                </span>
                              )}
                              {userLabel && (
                                <span
                                  className={`text-[9px] truncate block mt-0.5 ${
                                    frente.estado === 'SEPARADO'
                                      ? 'text-orange-600/80 dark:text-orange-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {userLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {/* 2. REGRESO DE MATERIAL (Verde cuando es el estado actual) */}
                      <div
                        className={`min-w-0 border-l pl-1.5 sm:pl-2 flex flex-col ${
                          frente.estado === 'ENTREGADO' ? 'border-emerald-200 dark:border-emerald-800/50' : 'border-border/50'
                        }`}
                      >
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider mb-0.5 ${
                            frente.estado === 'ENTREGADO'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-text-muted'
                          }`}
                        >
                          Regreso Material
                        </span>
                        {(() => {
                          const parts = formatTimestampParts(frente.fechaEntregado);
                          if (!parts) {
                            return <span className="text-text-muted/40 font-bold text-[10px] block">—</span>;
                          }
                          const userLabel = frente.entregadoPor && !isTimestampHistorico(frente.fechaEntregado)
                            ? (frente.entregadoPor.nombre || frente.entregadoPor.usuario)
                            : null;
                          return (
                            <div title={`${parts.fecha}${parts.hora ? ` ${parts.hora}` : ''}${userLabel ? ` - ${userLabel}` : ''}`}>
                              <span
                                className={`text-[10px] leading-tight block ${
                                  frente.estado === 'ENTREGADO'
                                    ? 'font-bold text-emerald-700 dark:text-emerald-300'
                                    : 'font-semibold text-text-primary'
                                }`}
                              >
                                {parts.fecha}
                              </span>
                              {parts.hora && (
                                <span
                                  className={`text-[9px] leading-tight block mt-0.5 ${
                                    frente.estado === 'ENTREGADO'
                                      ? 'text-emerald-700/80 dark:text-emerald-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {parts.hora}
                                </span>
                              )}
                              {userLabel && (
                                <span
                                  className={`text-[9px] truncate block mt-0.5 ${
                                    frente.estado === 'ENTREGADO'
                                      ? 'text-emerald-700/80 dark:text-emerald-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {userLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {/* 3. DESCONTADO (Morado cuando es el estado actual) */}
                      <div
                        className={`min-w-0 border-l pl-1.5 sm:pl-2 flex flex-col ${
                          frente.estado === 'DESCONTADO' ? 'border-purple-200 dark:border-purple-800/50' : 'border-border/50'
                        }`}
                      >
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider mb-0.5 ${
                            frente.estado === 'DESCONTADO'
                              ? 'text-purple-700 dark:text-purple-400'
                              : 'text-text-muted'
                          }`}
                        >
                          Descontado
                        </span>
                        {(() => {
                          const parts = formatTimestampParts(frente.fechaDescontado);
                          if (!parts) {
                            return <span className="text-text-muted/40 font-bold text-[10px] block">—</span>;
                          }
                          const userLabel = frente.descontadoPor && !isTimestampHistorico(frente.fechaDescontado)
                            ? (frente.descontadoPor.nombre || frente.descontadoPor.usuario)
                            : null;
                          return (
                            <div title={`${parts.fecha}${parts.hora ? ` ${parts.hora}` : ''}${userLabel ? ` - ${userLabel}` : ''}`}>
                              <span
                                className={`text-[10px] leading-tight block ${
                                  frente.estado === 'DESCONTADO'
                                    ? 'font-bold text-purple-700 dark:text-purple-300'
                                    : 'font-semibold text-text-primary'
                                }`}
                              >
                                {parts.fecha}
                              </span>
                              {parts.hora && (
                                <span
                                  className={`text-[9px] leading-tight block mt-0.5 ${
                                    frente.estado === 'DESCONTADO'
                                      ? 'text-purple-600/80 dark:text-purple-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {parts.hora}
                                </span>
                              )}
                              {userLabel && (
                                <span
                                  className={`text-[9px] truncate block mt-0.5 ${
                                    frente.estado === 'DESCONTADO'
                                      ? 'text-purple-600/80 dark:text-purple-400/80'
                                      : 'text-text-muted'
                                  }`}
                                >
                                  {userLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Acciones del frente */}
                    <div className="pt-0.5 flex flex-col gap-1.5">
                      {isOperating ? (
                        <div className="flex items-center justify-center py-1.5 text-2xs text-text-muted gap-1.5 bg-cuadra-arena/30 rounded-lg">
                          <Spinner size="12px" />
                          <span>Procesando...</span>
                        </div>
                      ) : (
                        <>
                          {/* ENTREGA AFECTADA (ANTES SEPARAR) */}
                          {frente.estado === 'PENDIENTE' && canUserOperateSeparar && (
                            confirmInlineAction?.tipoFrente === frente.tipoFrente &&
                            confirmInlineAction.accion === 'separar' ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmInlineAction(null);
                                    handleSepararFrente(frente.tipoFrente);
                                  }}
                                  className="flex-1 text-xs h-8 inline-flex items-center justify-center gap-1 rounded-lg font-bold bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white shadow-xs transition-colors cursor-pointer"
                                >
                                  <Icon name="check" size="xs" />
                                  <span>¿Confirmar entrega afectada?</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmInlineAction(null)}
                                  className="h-8 px-2.5 inline-flex items-center justify-center rounded-lg border border-border bg-app-surface hover:bg-app-surface-muted text-text-secondary text-xs transition-colors cursor-pointer"
                                  title="Cancelar"
                                >
                                  <Icon name="close" size="xs" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmInlineAction({
                                    tipoFrente: frente.tipoFrente,
                                    accion: 'separar',
                                  })
                                }
                                className="w-full text-xs h-8 inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <span>Entrega Afectada</span>
                                <Icon name="arrow_forward" size="xs" />
                              </button>
                            )
                          )}

                          {/* REGRESO DE MATERIAL (ANTES ENTREGAR A PRODUCCION) */}
                          {frente.estado === 'SEPARADO' && canUserOperateEntregar && (
                            confirmInlineAction?.tipoFrente === frente.tipoFrente &&
                            confirmInlineAction.accion === 'entregar' ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmInlineAction(null);
                                    handleEntregarFrente(frente.tipoFrente);
                                  }}
                                  className="flex-1 text-xs h-8 inline-flex items-center justify-center gap-1 rounded-lg font-bold bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white shadow-xs transition-colors cursor-pointer"
                                >
                                  <Icon name="check" size="xs" />
                                  <span>¿Confirmar regreso material?</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmInlineAction(null)}
                                  className="h-8 px-2.5 inline-flex items-center justify-center rounded-lg border border-border bg-app-surface hover:bg-app-surface-muted text-text-secondary text-xs transition-colors cursor-pointer"
                                  title="Cancelar"
                                >
                                  <Icon name="close" size="xs" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmInlineAction({
                                    tipoFrente: frente.tipoFrente,
                                    accion: 'entregar',
                                  })
                                }
                                className="w-full text-xs h-8 inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <span>Regreso de Material</span>
                                <Icon name="arrow_forward" size="xs" />
                              </button>
                            )
                          )}

                          {/* DESCONTAR EN SISTEMA */}
                          {frente.estado === 'ENTREGADO' && canUserOperateDescontar && (
                            confirmInlineAction?.tipoFrente === frente.tipoFrente &&
                            confirmInlineAction.accion === 'descontar' ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmInlineAction(null);
                                    handleDescontarFrente(frente.tipoFrente);
                                  }}
                                  className="flex-1 text-xs h-8 inline-flex items-center justify-center gap-1 rounded-lg font-bold bg-purple-700 hover:bg-purple-800 active:bg-purple-900 text-white shadow-xs transition-colors cursor-pointer"
                                >
                                  <Icon name="check" size="xs" />
                                  <span>¿Confirmar descuento?</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmInlineAction(null)}
                                  className="h-8 px-2.5 inline-flex items-center justify-center rounded-lg border border-border bg-app-surface hover:bg-app-surface-muted text-text-secondary text-xs transition-colors cursor-pointer"
                                  title="Cancelar"
                                >
                                  <Icon name="close" size="xs" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmInlineAction({
                                    tipoFrente: frente.tipoFrente,
                                    accion: 'descontar',
                                  })
                                }
                                className="w-full text-xs h-8 inline-flex items-center justify-center rounded-lg font-semibold bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <Icon name="done_all" size="xs" className="mr-1" />
                                Descontar en Sistema
                              </button>
                            )
                          )}

                          {(frente.estado === 'SEPARADO' || frente.estado === 'ENTREGADO') &&
                            canUserOperateRetroceder && (
                              <button
                                type="button"
                                onClick={() => handleRetrocederFrente(frente.tipoFrente)}
                                className="w-full inline-flex items-center justify-center gap-1 text-[11px] font-medium text-text-muted hover:text-warning-text hover:bg-warning/10 py-1 px-2 rounded-md transition-colors cursor-pointer"
                              >
                                <Icon name="undo" size="xs" className="opacity-70" />
                                <span>Retroceder</span>
                              </button>
                            )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {canViewActivity && (
          <details className="group overflow-hidden rounded-xl border border-border bg-app-surface">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold tracking-wide text-text-primary marker:hidden">
              <span className="flex items-center gap-2"><Icon name="history" size="xs" className="text-brand-primary" /> ACTIVIDAD</span>
              <Icon name="expand_more" size="xs" className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-border p-4">
              <div className="rounded-lg bg-app-surface-muted/40 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Registro original</p>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                  <p><span className="text-text-muted">Registrado:</span> <span className="font-medium text-text-primary">{formatFechaHoraActividad(data.fechaCreacion)}</span></p>
                  <p><span className="text-text-muted">Por:</span> <span className="font-medium text-text-primary">{data.creadoPorUsuario?.nombre ?? '—'}</span></p>
                  <p className="sm:col-span-2"><span className="text-text-muted">Fecha requerida original:</span> <span className="font-semibold text-text-primary">{formatFechaLocal(data.fechaRequeridaOriginal ?? data.fechaRequerida)}</span></p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-text-muted">Cambios de fecha requerida</p>
                {data.historialFechasRequeridas?.length ? (
                  <ol className="space-y-2">
                    {data.historialFechasRequeridas.map((cambio) => (
                      <li key={cambio.id} className="rounded-lg border border-border/70 p-3 text-xs">
                        <p className="font-semibold text-text-primary">{formatFechaLocal(cambio.fechaRequeridaAnterior)} <Icon name="arrow_forward" size="10px" className="mx-1 inline" /> {formatFechaLocal(cambio.fechaRequeridaNueva)}</p>
                        <p className="mt-1 text-text-muted">{cambio.usuario.nombre} · {formatFechaHoraActividad(cambio.fechaCambio)}</p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="rounded-lg border border-dashed border-border p-3 text-xs text-text-muted">La fecha requerida no se ha modificado.</p>
                )}
              </div>
            </div>
          </details>
        )}
      </ModalBody>

      <ModalFooter className="flex items-center justify-between p-4 sm:p-5 border-t border-border bg-app-surface-muted/30">
        <div className="flex items-center gap-2">
          <Button type="button" variant="cancelar" onClick={onClose} className="h-9 text-xs">
            Cerrar
          </Button>
        </div>
      </ModalFooter>
    </Modal>
  );
}
