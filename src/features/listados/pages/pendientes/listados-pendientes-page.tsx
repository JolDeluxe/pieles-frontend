import { useState, useMemo, useCallback, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { useListados } from '../../hooks/use-listados';
import { useLineasProduccion } from '../../hooks/use-lineas-produccion';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { ListadosPendientesParalelaTable } from '../../components/listados-pendientes-paralela-table';
import { ListadoDetailModal } from '../../components/listado-detail-modal';
import { ListadoFormModal } from '../../components/listado-form-modal';
import { ListadoTransitionModal, type TransitionAction } from '../../components/listado-transition-modal';
import { ListadoAccionModal, type AccionOperativaAlmacen } from '../../components/listado-accion-modal';
import { ListadoBatchAccionModal, type BatchAccionOperativa } from '../../components/listado-batch-accion-modal';
import { Button } from '@/components/ui/button';
import { listadosApi } from '../../api/listados-api';
import { clasificarListadosPorArea, canOperateListadoFrente } from '../../utils/classify-listados';
import { TIPO_FRENTE_CONFIG } from '@/config/status-config';
import type { ListadoItem, TipoFrenteMaterial } from '../../types/listados.types';

/**
 * Formatea una fecha ISO/YYYY-MM-DD → dd/mm/aaaa sin UTC shift.
 */
function formatFecha(fechaStr: string): string {
  const solo = fechaStr.includes('T') ? fechaStr.slice(0, 10) : fechaStr;
  const [year, month, day] = solo.split('-');
  if (!year || !month || !day) return fechaStr;
  return `${day}/${month}/${year}`;
}

/**
 * Submódulo PENDIENTES de Listados.
 *
 * Tablero Operativo de Piso dividido en dos bloques paralelos:
 * - BOTA (Izquierda): NO | LISTADO | Fecha Req. | Estado | Línea | DIR | IND | Acciones
 * - ACCESORIOS (Derecha): NO | LISTADO | Fecha Req. | Estado | Línea | DIR | IND | BOL | Acciones
 */
export function ListadosPendientesPage(): ReactNode {
  const { user, rol, hasPermission } = usePermissions();
  const canVer = hasPermission('listado:ver');

  // Los almacenistas tienen la vista de Pendientes en modo informativo / consulta.
  // Su operación activa (separar / entregar) se realiza exclusivamente en /listados/almacen.
  const isAlmacenista = rol === 'ALMACENISTA';

  // Permisos efectivos para operaciones de piso en Pendientes
  const canSeparar = !isAlmacenista && hasPermission('listado:separar');
  const canEntregar = !isAlmacenista && hasPermission('listado:entregar');
  const canDescontar = hasPermission('listado:descontar');
  const canRetroceder = (rol === 'ADMIN' || rol === 'SUPER_ADMIN') && hasPermission('listado:retroceder');
  const canCancelar = !isAlmacenista && hasPermission('listado:cancelar');
  const canEditar = !isAlmacenista && hasPermission('listado:editar');

  const canInteract = !isAlmacenista && (canSeparar || canEntregar || canDescontar);

  const {
    items,
    pagination,
    isLoading,
    error,
    contadores,
    contadoresLoading,
    contadoresError,
    reloadListados,
    setPage,
    highlightedIds,
    entregandoIds,
    descontandoIds,
    triggerHighlight: streamTriggerHighlight,
  } = useListados({
    fixedEstado: 'PENDIENTE,SEPARADO,ENTREGADO_A_PRODUCCION',
    modoGlobal: true,
    customLimit: 1000,
    vistaContador: 'PENDIENTES',
  });

  const { todasLasLineas, departamentos } = useLineasProduccion();

  // En la vista general de PENDIENTES se muestran todos los frentes sin recortar por perfil
  const operativeFrentes = null;

  // ─── Estado de modales y feedback ──────────────────────────────────────────
  const [selectedListado, setSelectedListado] = useState<ListadoItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [isTransitionOpen, setIsTransitionOpen] = useState<boolean>(false);
  const [transitionAction, setTransitionAction] = useState<TransitionAction>('retroceder');
  const [transitionTipoFrente, setTransitionTipoFrente] = useState<TipoFrenteMaterial | undefined>(undefined);
  const [mutatingRows, setMutatingRows] = useState<Record<number, string | null>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [highlightedListadoId, setHighlightedListadoId] = useState<number | number[] | null>(null);
  const [entregandoListadoId, setEntregandoListadoId] = useState<number | number[] | null>(null);
  const [entregandoFrente, setEntregandoFrente] = useState<TipoFrenteMaterial | null>(null);
  const [descontandoListadoId, setDescontandoListadoId] = useState<number | number[] | null>(null);
  const [descontandoFrente, setDescontandoFrente] = useState<TipoFrenteMaterial | null>(null);

  const triggerHighlight = (id: number | number[]) => {
    setHighlightedListadoId(id);
    // El destello en amarillo se desvanece suavemente a los 4.5 segundos
    setTimeout(() => {
      setHighlightedListadoId((curr) => {
        if (Array.isArray(id) && Array.isArray(curr)) {
          return curr.filter((i) => !id.includes(i));
        }
        return curr === id ? null : curr;
      });
    }, 4500);
  };

  // ─── Selección Múltiple y Operaciones Masivas (Batch) ────────────────────
  const [selectedBotaIds, setSelectedBotaIds] = useState<number[]>([]);
  const [selectedAccesoriosIds, setSelectedAccesoriosIds] = useState<number[]>([]);
  const [isBatchSubmitting, setIsBatchSubmitting] = useState<boolean>(false);
  const [batchModal, setBatchModal] = useState<{
    isOpen: boolean;
    area: 'BOTA' | 'ACCESORIOS';
    accion: BatchAccionOperativa;
    tipoFrente: TipoFrenteMaterial;
  }>({
    isOpen: false,
    area: 'BOTA',
    accion: 'separar',
    tipoFrente: 'DIRECTOS',
  });

  // Verificador estricto de si un listado es operable por el usuario según su estado y alcance
  const isListadoOperable = useCallback(
    (item: ListadoItem): boolean => {
      const frentes = item.frentes ?? [];
      return frentes.some((f) => {
        if (f.estado === 'PENDIENTE') {
          return canSeparar && canOperateListadoFrente(user, f.tipoFrente, 'almacen');
        }
        if (f.estado === 'SEPARADO') {
          return canEntregar && canOperateListadoFrente(user, f.tipoFrente, 'almacen');
        }
        if (f.estado === 'ENTREGADO') {
          return canDescontar && canOperateListadoFrente(user, f.tipoFrente, 'auditoria');
        }
        return false;
      });
    },
    [user, canSeparar, canEntregar, canDescontar],
  );

  const handleToggleSelectBota = (id: number) => {
    if (!canInteract) return;
    const item = botaItems.find((i) => i.id === id);
    if (!item || !isListadoOperable(item)) return;
    setSelectedBotaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleSelectAccesorios = (id: number) => {
    if (!canInteract) return;
    const item = accesoriosItems.find((i) => i.id === id);
    if (!item || !isListadoOperable(item)) return;
    setSelectedAccesoriosIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  // Modal operativo (Separar / Entregar / Descontar)
  const [modalAccion, setModalAccion] = useState<{
    isOpen: boolean;
    listado: ListadoItem | null;
    tipoFrente: TipoFrenteMaterial;
    accion: AccionOperativaAlmacen;
  }>({
    isOpen: false,
    listado: null,
    tipoFrente: 'DIRECTOS',
    accion: 'separar',
  });

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };

  const [shouldReopenDetailOnTransitionClose, setShouldReopenDetailOnTransitionClose] = useState<boolean>(false);

  const handleOpenDetail = (listado: ListadoItem) => {
    setSelectedListado(listado);
    setIsDetailOpen(true);
  };

  const handleOpenEditar = (listado: ListadoItem) => {
    if (rol === 'AUDITOR' && listado.fechaRequeridaBloqueada) return;
    setSelectedListado(listado);
    setIsFormOpen(true);
  };

  const handleOpenRetrocederFrente = (listado: ListadoItem, tipoFrente?: TipoFrenteMaterial, fromDetail = false) => {
    if (!canRetroceder) return;
    setSelectedListado(listado);
    setTransitionTipoFrente(tipoFrente);
    setTransitionAction('retroceder');
    setShouldReopenDetailOnTransitionClose(fromDetail);
    setIsTransitionOpen(true);
  };

  const handleOpenCancelarListado = (listado: ListadoItem) => {
    if (!canCancelar) return;
    setSelectedListado(listado);
    setTransitionTipoFrente(undefined);
    setTransitionAction('cancelar');
    setIsTransitionOpen(true);
  };

  const handleRequestSepararFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    if (!canInteract) return;
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'separar',
    });
  };

  const handleRequestEntregarFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    if (!canInteract) return;
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'entregar',
    });
  };

  const handleRequestDescontarFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    if (!canInteract) return;
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'descontar',
    });
  };

  // Confirmación desde el modal
  const handleConfirmAccionOperativa = async ({ entregarTambien }: { entregarTambien?: boolean }) => {
    const { listado, tipoFrente, accion } = modalAccion;
    if (!listado || !canInteract) return;

    setMutatingRows((prev) => ({ ...prev, [listado.id]: accion }));
    try {
      if (accion === 'separar') {
        const resSeparar = await listadosApi.separar(listado.id, tipoFrente);
        if (!resSeparar.success) {
          showFeedback('error', resSeparar.message || 'Error al registrar entrega afectada.');
          return;
        }

        if (entregarTambien) {
          const resEntregar = await listadosApi.entregar(listado.id, tipoFrente);
          if (!resEntregar.success) {
            showFeedback(
              'error',
              `Se registró entrega afectada, pero ocurrió un error al registrar regreso: ${resEntregar.message || 'Error al entregar.'}`,
            );
          } else {
            showFeedback(
              'success',
              `Programa ${listado.numeroListado}: entrega afectada y regreso de material registrados.`,
            );
          }
        } else {
          showFeedback(
            'success',
            `Programa ${listado.numeroListado}: Entrega Afectada registrada (Palomita Naranja).`,
          );
        }
      } else if (accion === 'entregar') {
        const res = await listadosApi.entregar(listado.id, tipoFrente);
        if (res.success) {
          showFeedback(
            'success',
            `Programa ${listado.numeroListado}: Regreso de Material registrado (Palomita Verde).`,
          );
        } else {
          showFeedback('error', res.message || 'Error al registrar regreso de material.');
        }
      } else if (accion === 'descontar') {
        const res = await listadosApi.descontar(listado.id, tipoFrente);
        if (res.success) {
          showFeedback(
            'success',
            `Programa ${listado.numeroListado} descontado en sistema exitosamente.`,
          );
        } else {
          showFeedback('error', res.message || 'Error al descontar en sistema.');
        }
      }

      setModalAccion((prev) => ({ ...prev, isOpen: false }));

      if (accion === 'descontar') {
        setDescontandoListadoId(listado.id);
        setDescontandoFrente(tipoFrente);
        setTimeout(() => {
          setDescontandoListadoId((curr) => (curr === listado.id ? null : curr));
          setDescontandoFrente((curr) => (curr === tipoFrente ? null : curr));
          reloadListados();
        }, 2000);
      } else if (accion === 'entregar' || Boolean(entregarTambien)) {
        setEntregandoListadoId(listado.id);
        setEntregandoFrente(tipoFrente);
        setTimeout(() => {
          setEntregandoListadoId((curr) => (curr === listado.id ? null : curr));
          setEntregandoFrente((curr) => (curr === tipoFrente ? null : curr));
          reloadListados();
        }, 2000);
      } else {
        triggerHighlight(listado.id);
        reloadListados();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al ejecutar la acción.';
      showFeedback('error', msg);
      reloadListados();
    } finally {
      setMutatingRows((prev) => ({ ...prev, [listado.id]: null }));
    }
  };

  // ─── Regla de Negocio PENDIENTES GENERAL ───────────────────────────────────
  // Desaparecen únicamente cuando TODO (todos los frentes que apliquen) esté en DESCONTADO.
  // Mientras falte alguno por separar, entregar o descontar, permanece en la lista.
  // Si el listado está en proceso de animación (descontando o entregando), se retiene
  // para permitir que se reproduzca el destello morado o verde antes de desaparecer.
  const combinedHighlightedIds = useMemo(() => {
    const local = Array.isArray(highlightedListadoId)
      ? highlightedListadoId
      : highlightedListadoId
        ? [highlightedListadoId]
        : [];
    return Array.from(new Set([...highlightedIds, ...local]));
  }, [highlightedIds, highlightedListadoId]);

  const combinedEntregandoIds = useMemo(() => {
    const local = Array.isArray(entregandoListadoId)
      ? entregandoListadoId
      : entregandoListadoId
        ? [entregandoListadoId]
        : [];
    return Array.from(new Set([...entregandoIds, ...local]));
  }, [entregandoIds, entregandoListadoId]);

  const combinedDescontandoIds = useMemo(() => {
    const local = Array.isArray(descontandoListadoId)
      ? descontandoListadoId
      : descontandoListadoId
        ? [descontandoListadoId]
        : [];
    return Array.from(new Set([...descontandoIds, ...local]));
  }, [descontandoIds, descontandoListadoId]);

  const itemsPendientes = useMemo(() => {
    return items.filter((item) => {
      const isCurrentlyDescontando = combinedDescontandoIds.includes(item.id);
      const isCurrentlyEntregando = combinedEntregandoIds.includes(item.id);

      if (isCurrentlyDescontando || isCurrentlyEntregando) {
        return true;
      }

      if ((item.estado as string) === 'CANCELADO' || (item.estado as string) === 'DESCONTADO') {
        return false;
      }
      if (item.frentes && item.frentes.length > 0) {
        // Permanece visible si al menos UN frente aún no está DESCONTADO
        return item.frentes.some((f) => f.estado !== 'DESCONTADO');
      }
      return (item.estado as string) !== 'DESCONTADO' && (item.estado as string) !== 'CANCELADO';
    });
  }, [items, combinedDescontandoIds, combinedEntregandoIds]);

  // Clasificación dinámica de registros en BOTA y ACCESORIOS desde el catálogo del backend
  const { botaItems, accesoriosItems, noClasificados } = useMemo(() => {
    return clasificarListadosPorArea(itemsPendientes, todasLasLineas);
  }, [itemsPendientes, todasLasLineas]);

  // Ítems seleccionados completos
  const selectedBotaListados = useMemo(() => {
    return botaItems.filter((item) => selectedBotaIds.includes(item.id));
  }, [botaItems, selectedBotaIds]);

  const selectedAccesoriosListados = useMemo(() => {
    return accesoriosItems.filter((item) => selectedAccesoriosIds.includes(item.id));
  }, [accesoriosItems, selectedAccesoriosIds]);

  // Conteo de elegibilidad dinámica para las barras de lote
  const botaEligibles = useMemo(() => {
    const frentesToCheck = ['DIRECTOS', 'INDIRECTOS'] as TipoFrenteMaterial[];
    let canSepararCount = 0;
    let canEntregarCount = 0;
    let canDescontarCount = 0;

    selectedBotaListados.forEach((item) => {
      const frentes = (item.frentes ?? []).filter((f) => frentesToCheck.includes(f.tipoFrente));
      if (frentes.some((f) => f.estado === 'PENDIENTE' && canOperateListadoFrente(user, f.tipoFrente, 'almacen'))) {
        canSepararCount++;
      }
      if (frentes.some((f) => f.estado === 'SEPARADO' && canOperateListadoFrente(user, f.tipoFrente, 'almacen'))) {
        canEntregarCount++;
      }
      if (frentes.some((f) => f.estado === 'ENTREGADO' && canOperateListadoFrente(user, f.tipoFrente, 'auditoria'))) {
        canDescontarCount++;
      }
    });

    return { canSepararCount, canEntregarCount, canDescontarCount };
  }, [selectedBotaListados, user]);

  const accesoriosEligibles = useMemo(() => {
    const frentesToCheck = ['DIRECTOS', 'INDIRECTOS', 'BOLSAS'] as TipoFrenteMaterial[];
    let canSepararCount = 0;
    let canEntregarCount = 0;
    let canDescontarCount = 0;

    selectedAccesoriosListados.forEach((item) => {
      const frentes = (item.frentes ?? []).filter((f) => frentesToCheck.includes(f.tipoFrente));
      if (frentes.some((f) => f.estado === 'PENDIENTE' && canOperateListadoFrente(user, f.tipoFrente, 'almacen'))) {
        canSepararCount++;
      }
      if (frentes.some((f) => f.estado === 'SEPARADO' && canOperateListadoFrente(user, f.tipoFrente, 'almacen'))) {
        canEntregarCount++;
      }
      if (frentes.some((f) => f.estado === 'ENTREGADO' && canOperateListadoFrente(user, f.tipoFrente, 'auditoria'))) {
        canDescontarCount++;
      }
    });

    return { canSepararCount, canEntregarCount, canDescontarCount };
  }, [selectedAccesoriosListados, user]);

  // Handler de confirmación del modal masivo
  const handleConfirmBatchAccion = async ({
    tipoFrente,
    entregarTambien,
    motivo,
  }: {
    tipoFrente: TipoFrenteMaterial;
    entregarTambien?: boolean;
    motivo?: string;
  }) => {
    if (!canInteract) return;
    const { area, accion } = batchModal;
    const selectedListados = area === 'BOTA' ? selectedBotaListados : selectedAccesoriosListados;

    // Filtrar solo los que realmente son elegibles para la acción solicitada y dentro del alcance operativo
    const listadosElegibles = selectedListados.filter((item) => {
      const f = item.frentes?.find((fr) => fr.tipoFrente === tipoFrente);
      if (!f) return false;
      if (accion === 'separar') return f.estado === 'PENDIENTE' && canOperateListadoFrente(user, f.tipoFrente, 'almacen');
      if (accion === 'entregar') return f.estado === 'SEPARADO' && canOperateListadoFrente(user, f.tipoFrente, 'almacen');
      if (accion === 'descontar') return f.estado === 'ENTREGADO' && canOperateListadoFrente(user, f.tipoFrente, 'auditoria');
      return false;
    });

    const ids = listadosElegibles.map((l) => l.id);
    if (ids.length === 0) {
      showFeedback('error', `Ninguno de los listados seleccionados puede transicionar (${accion.toUpperCase()}) en ${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}.`);
      setBatchModal((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    setIsBatchSubmitting(true);
    try {
      const res = await listadosApi.batchOperar({
        ids,
        accion,
        tipoFrente,
        motivo,
      });

      if (!res.success || !res.data) {
        showFeedback('error', res.message || 'Error al procesar la operación en lote.');
        return;
      }

      const { procesados, fallidosCount, fallidos } = res.data;

      // Si además se marcó "entregarTambien" en acción 'separar'
      if (accion === 'separar' && entregarTambien && procesados > 0) {
        const exitososIds = res.data.exitosos.map((e) => e.id);
        const resEntregar = await listadosApi.batchOperar({
          ids: exitososIds,
          accion: 'entregar',
          tipoFrente,
          motivo,
        });

        if (resEntregar.success && resEntregar.data) {
          showFeedback(
            'success',
            `Lote completado: ${resEntregar.data.procesados} listados separados y entregados a producción (${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}).`,
          );
        } else {
          showFeedback(
            'error',
            `Se separaron ${procesados} listados, pero hubo error al entregarlos a producción.`,
          );
        }
      } else {
        if (fallidosCount === 0) {
          showFeedback(
            'success',
            `Operación completada: ${procesados} listados actualizados en ${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente}.`,
          );
        } else {
          showFeedback(
            'warning' as 'error',
            `Procesados: ${procesados}. ${fallidosCount} omitidos: ${fallidos[0]?.error ?? ''}`,
          );
        }
      }

      const exitososIds = res.data.exitosos.map((e) => e.id);

      // Retirar de la selección ÚNICAMENTE los listados procesados con éxito
      if (area === 'BOTA') {
        setSelectedBotaIds((prev) => prev.filter((id) => !exitososIds.includes(id)));
      } else {
        setSelectedAccesoriosIds((prev) => prev.filter((id) => !exitososIds.includes(id)));
      }

      setBatchModal((prev) => ({ ...prev, isOpen: false }));

      if (accion === 'descontar' && exitososIds.length > 0) {
        setDescontandoListadoId(exitososIds);
        setDescontandoFrente(tipoFrente);
        setTimeout(() => {
          setDescontandoListadoId(null);
          setDescontandoFrente(null);
          reloadListados();
        }, 2000);
      } else if ((accion === 'entregar' || Boolean(entregarTambien)) && exitososIds.length > 0) {
        setEntregandoListadoId(exitososIds);
        setEntregandoFrente(tipoFrente);
        setTimeout(() => {
          setEntregandoListadoId(null);
          setEntregandoFrente(null);
          reloadListados();
        }, 2000);
      } else if (exitososIds.length > 0) {
        triggerHighlight(exitososIds);
        reloadListados();
      } else {
        reloadListados();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado en lote.';
      showFeedback('error', msg);
      reloadListados();
    } finally {
      setIsBatchSubmitting(false);
    }
  };

  // ─── Sin permiso ──────────────────────────────────────────────────────────
  if (!canVer) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <div className="w-14 h-14 rounded-full bg-danger/10 flex items-center justify-center">
          <Icon name="lock" size="lg" className="text-danger" />
        </div>
        <h2 className="text-lg font-semibold text-text-primary">Acceso restringido</h2>
        <p className="text-sm text-text-secondary max-w-sm">
          No tienes permiso para ver el módulo de Listados.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">

      {/* Feedback flotante */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between shadow-xs ${
            feedback.type === 'success'
              ? 'bg-success-subtle border-success/30 text-success-text'
              : 'bg-danger/10 border-danger/30 text-danger'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <Icon name={feedback.type === 'success' ? 'check_circle' : 'error'} size="sm" />
            {feedback.message}
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-current opacity-70 hover:opacity-100">
            <Icon name="close" size="xs" />
          </button>
        </div>
      )}


      {/* Discrepancias / No clasificados de Almacén MBC */}
      {noClasificados.length > 0 && !isLoading && (
        <div className="p-3 bg-warning-subtle border border-warning/30 rounded-xl text-xs text-warning-text flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon name="warning" size="xs" className="shrink-0" />
            <span>
              Hay {noClasificados.length} listado(s) de Almacén MBC con línea sin área asignada en el catálogo ({noClasificados.map((i) => i.lineaProduccion.codigo).join(', ')}). No se enviaron a ningún bloque para evitar clasificaciones erróneas.
            </span>
          </div>
        </div>
      )}

      {/* Error de red */}
      {error && !isLoading && (
        <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg text-xs text-danger font-medium flex items-center gap-2">
          <Icon name="error" size="xs" />
          {error}
        </div>
      )}

      {/* ─── Barras Flotantes de Operaciones en Lote (BOTA y ACCESORIOS) ─── */}
      {canInteract && (selectedBotaIds.length > 0 || selectedAccesoriosIds.length > 0) && (
        <div className="sticky top-2 z-30 grid grid-cols-1 md:grid-cols-2 gap-3 py-1">
          {/* Barra Lote BOTA */}
          {selectedBotaIds.length > 0 && (
            <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-app-surface border border-border/80 shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-bold text-xs uppercase text-brand-primary tracking-wide">
                  <span>Bota</span>
                  <span className="text-[11px] font-mono font-bold bg-cuadra-arena/60 text-text-primary px-1.5 py-0.2 rounded border border-border/60">
                    {selectedBotaIds.length}
                  </span>
                </span>
                <span className="text-border text-xs">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedBotaIds([])}
                  className="text-xs text-text-muted hover:text-danger transition-colors cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canSeparar && botaEligibles.canSepararCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-amber-700 border-amber-300 hover:bg-amber-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'BOTA',
                        accion: 'separar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Separar ({botaEligibles.canSepararCount})
                  </Button>
                )}
                {canEntregar && botaEligibles.canEntregarCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-emerald-700 border-emerald-300 hover:bg-emerald-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'BOTA',
                        accion: 'entregar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Entregar ({botaEligibles.canEntregarCount})
                  </Button>
                )}
                {canDescontar && botaEligibles.canDescontarCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-purple-700 border-purple-300 hover:bg-purple-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'BOTA',
                        accion: 'descontar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Descontar ({botaEligibles.canDescontarCount})
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Barra Lote ACCESORIOS */}
          {selectedAccesoriosIds.length > 0 && (
            <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-app-surface border border-border/80 shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-bold text-xs uppercase text-brand-secondary tracking-wide">
                  <span>Accesorios</span>
                  <span className="text-[11px] font-mono font-bold bg-cuadra-arena/60 text-text-primary px-1.5 py-0.2 rounded border border-border/60">
                    {selectedAccesoriosIds.length}
                  </span>
                </span>
                <span className="text-border text-xs">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedAccesoriosIds([])}
                  className="text-xs text-text-muted hover:text-danger transition-colors cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canSeparar && accesoriosEligibles.canSepararCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-amber-700 border-amber-300 hover:bg-amber-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'ACCESORIOS',
                        accion: 'separar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Separar ({accesoriosEligibles.canSepararCount})
                  </Button>
                )}
                {canEntregar && accesoriosEligibles.canEntregarCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-emerald-700 border-emerald-300 hover:bg-emerald-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'ACCESORIOS',
                        accion: 'entregar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Entregar ({accesoriosEligibles.canEntregarCount})
                  </Button>
                )}
                {canDescontar && accesoriosEligibles.canDescontarCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-purple-700 border-purple-300 hover:bg-purple-50 font-medium"
                    onClick={() => {
                      setBatchModal({
                        isOpen: true,
                        area: 'ACCESORIOS',
                        accion: 'descontar',
                        tipoFrente: 'DIRECTOS',
                      });
                    }}
                  >
                    Descontar ({accesoriosEligibles.canDescontarCount})
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TABLA OPERATIVA PARALELA (BOTA / ACCESORIOS) ────────────────── */}
      <ListadosPendientesParalelaTable
        botaItems={botaItems}
        accesoriosItems={accesoriosItems}
        formatFecha={formatFecha}
        isLoading={isLoading}
        contadores={contadores}
        contadoresLoading={contadoresLoading}
        contadoresError={contadoresError}
        showPorcentajes
        page={pagination.page}
        limit={pagination.limit}
        emptyMessage="Sin listados pendientes"
        frentesPermitidos={null}
        isBotaDisabled={false}
        isAccesoriosDisabled={false}
        highlightedListadoId={combinedHighlightedIds}
        entregandoListadoId={combinedEntregandoIds}
        entregandoFrente={entregandoFrente}
        descontandoListadoId={combinedDescontandoIds}
        descontandoFrente={descontandoFrente}
        allowSelection={canInteract}
        isItemOperable={isListadoOperable}
        selectedBotaIds={selectedBotaIds}
        selectedAccesoriosIds={selectedAccesoriosIds}
        onToggleSelectBota={handleToggleSelectBota}
        onToggleSelectAccesorios={handleToggleSelectAccesorios}
        pagination={{
          currentPage: pagination.page,
          totalPages: pagination.totalPages,
          totalItems: pagination.total,
          itemsPerPage: pagination.limit,
          onPageChange: setPage,
        }}
        acciones={{
          onVerDetalle: handleOpenDetail,
          onEditar: handleOpenEditar,
          onSepararFrente: handleRequestSepararFrente,
          onEntregarFrente: handleRequestEntregarFrente,
          onDescontarFrente: handleRequestDescontarFrente,
          onRetrocederFrente: handleOpenRetrocederFrente,
          onCancelar: handleOpenCancelarListado,
          mutatingRows,
          canSeparar,
          canEntregar,
          canDescontar,
          canEditar,
          canRetroceder,
          canCancelar,
        }}
      />

      {/* Modales */}
      <ListadoDetailModal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        listado={selectedListado}
        allowOperar={!isAlmacenista}
        allowSeparar={!isAlmacenista}
        onEdit={(listado) => {
          setIsDetailOpen(false);
          handleOpenEditar(listado);
        }}
        onRequestCancelar={(listado) => {
          setIsDetailOpen(false);
          handleOpenCancelarListado(listado);
        }}
        onRequestRetroceder={(listado, tipoFrente) => {
          setIsDetailOpen(false);
          handleOpenRetrocederFrente(listado, tipoFrente, true);
        }}
        onListadoUpdated={(updated, meta) => {
          if (meta?.accion === 'descontar' && updated?.id) {
            setDescontandoListadoId(updated.id);
            setDescontandoFrente(meta.tipoFrente ?? null);
            setTimeout(() => {
              setDescontandoListadoId((curr) => (curr === updated.id ? null : curr));
              setDescontandoFrente((curr) => (curr === meta.tipoFrente ? null : curr));
              reloadListados();
            }, 2000);
          } else if (meta?.accion === 'entregar' && updated?.id) {
            setEntregandoListadoId(updated.id);
            setEntregandoFrente(meta.tipoFrente ?? null);
            setTimeout(() => {
              setEntregandoListadoId((curr) => (curr === updated.id ? null : curr));
              setEntregandoFrente((curr) => (curr === meta.tipoFrente ? null : curr));
              reloadListados();
            }, 2000);
          } else {
            if (updated?.id) {
              triggerHighlight(updated.id);
            } else if (selectedListado?.id) {
              triggerHighlight(selectedListado.id);
            }
            reloadListados();
          }
        }}
      />

      <ListadoFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setSelectedListado(null);
        }}
        listado={selectedListado}
        departamentos={departamentos}
        onSuccess={(updated) => {
          const savedItems = Array.isArray(updated) ? updated : updated ? [updated] : [];
          const numeros = savedItems.map((i) => i.numeroListado).join(', ');
          showFeedback(
            'success',
            savedItems.length > 1
              ? `${savedItems.length} listados registrados correctamente.`
              : `Listado ${numeros} registrado correctamente.`,
          );
          const ids = savedItems.map((i) => i.id);
          if (ids.length > 0) {
            streamTriggerHighlight(ids);
          }
          reloadListados();
        }}
      />

      <ListadoTransitionModal
        isOpen={isTransitionOpen}
        onClose={() => {
          setIsTransitionOpen(false);
          setTransitionTipoFrente(undefined);
          if (shouldReopenDetailOnTransitionClose) {
            setShouldReopenDetailOnTransitionClose(false);
            setIsDetailOpen(true);
          }
        }}
        listado={selectedListado}
        action={transitionAction}
        tipoFrente={transitionTipoFrente}
        onSuccess={(updated) => {
          setShouldReopenDetailOnTransitionClose(false);
          showFeedback('success', `Operación completada en listado ${updated.numeroListado}.`);
          if (updated?.id) {
            triggerHighlight(updated.id);
          }
          reloadListados();
        }}
      />

      <ListadoAccionModal
        isOpen={modalAccion.isOpen}
        onClose={() => setModalAccion((prev) => ({ ...prev, isOpen: false }))}
        listado={modalAccion.listado}
        tipoFrente={modalAccion.tipoFrente}
        accion={modalAccion.accion}
        onConfirm={handleConfirmAccionOperativa}
        isSubmitting={Boolean(modalAccion.listado && mutatingRows[modalAccion.listado.id])}
      />

      {/* Modal de Operaciones Masivas (Batch) */}
      <ListadoBatchAccionModal
        isOpen={batchModal.isOpen}
        onClose={() => setBatchModal((prev) => ({ ...prev, isOpen: false }))}
        selectedListados={batchModal.area === 'BOTA' ? selectedBotaListados : selectedAccesoriosListados}
        tipoFrente={batchModal.tipoFrente}
        availableFrentes={
          operativeFrentes ??
          (batchModal.area === 'BOTA'
            ? ['DIRECTOS', 'INDIRECTOS']
            : ['DIRECTOS', 'INDIRECTOS', 'BOLSAS'])
        }
        accion={batchModal.accion}
        onConfirm={handleConfirmBatchAccion}
        isSubmitting={isBatchSubmitting}
      />
    </div>
  );
}
