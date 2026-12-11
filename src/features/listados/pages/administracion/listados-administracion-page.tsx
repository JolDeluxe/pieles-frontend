import { useState, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { useListados } from '../../hooks/use-listados';
import { useLineasProduccion } from '../../hooks/use-lineas-produccion';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { ListadosPendientesParalelaTable } from '../../components/listados-pendientes-paralela-table';
import { ListadoFormModal } from '../../components/listado-form-modal';
import { ListadoDetailModal } from '../../components/listado-detail-modal';
import { ListadoTransitionModal, type TransitionAction } from '../../components/listado-transition-modal';
import { ListadoAccionModal } from '../../components/listado-accion-modal';
import { ListadoBatchAccionModal } from '../../components/listado-batch-accion-modal';
import { listadosApi } from '../../api/listados-api';
import { clasificarListadosPorArea } from '../../utils/classify-listados';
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

type AdminTab = 'todo' | 'por-afectar' | 'por-descontar';

function parseAdminTab(raw: string | null): AdminTab {
  if (raw === 'por-descontar') return 'por-descontar';
  if (raw === 'por-afectar' || raw === 'sin-avance') return 'por-afectar';
  return 'todo';
}

function isListadoPorDescontar(
  item: ListadoItem,
  descontandoListadoId: number | number[] | null,
): boolean {
  const isCurrentlyDescontando = Array.isArray(descontandoListadoId)
    ? descontandoListadoId.includes(item.id)
    : descontandoListadoId === item.id;

  if (item.estado === 'CANCELADO') return false;
  if (item.estado === 'DESCONTADO' && !isCurrentlyDescontando) return false;
  if (isCurrentlyDescontando) return true;

  return Boolean(item.frentes?.some((f) => f.estado === 'ENTREGADO'));
}

function isListadoPorAfectar(item: ListadoItem): boolean {
  if (item.estado !== 'PENDIENTE') return false;
  const frentes = item.frentes ?? [];
  const tieneAvance = frentes.some(
    (f) => f.estado === 'SEPARADO' || f.estado === 'ENTREGADO' || f.estado === 'DESCONTADO',
  );
  return !tieneAvance;
}

/**
 * Módulo unificado ADMINISTRACIÓN de Listados.
 *
 * Flujo operativo:
 * 1. AUDITOR crea el listado (PENDIENTE) → aparece en "Por Afectar" y "Todo".
 * 2. AUDITOR marca Entrega Afectada (SEPARADO) → individual o masivo.
 * 3. ALMACENISTA prepara material pendiente y marca Regreso de Material (ENTREGADO) cuando producción lo regresa.
 * 4. AUDITOR marca Descontado de Sistema (DESCONTADO) desde "Por Descontar" o "Todo" → individual o masivo.
 */
export function ListadosAdministracionPage(): ReactNode {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseAdminTab(searchParams.get('tab'));

  const handleSelectTab = (tab: AdminTab) => {
    setSelectedBotaIds([]);
    setSelectedAccesoriosIds([]);
    if (tab === 'todo') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  const { user, rol, hasPermission } = usePermissions();
  const canVer = hasPermission('listado:ver') || hasPermission('listado:crear');
  const canCrear = hasPermission('listado:crear');
  const canEditar = hasPermission('listado:editar');
  const canSeparar = hasPermission('listado:separar'); // Entrega Afectada
  const canEntregar = hasPermission('listado:entregar'); // Regreso de Material (solo Admin/SuperAdmin si aplica)
  const canDescontar = hasPermission('listado:descontar'); // Descontado de Sistema
  const canRetroceder = (rol === 'ADMIN' || rol === 'SUPER_ADMIN') && hasPermission('listado:retroceder');
  const canCancelar = hasPermission('listado:cancelar');
  const vistaContador = activeTab === 'por-afectar'
    ? 'ADMIN_POR_AFECTAR'
    : activeTab === 'por-descontar'
      ? 'ADMIN_POR_DESCONTAR'
      : 'ADMIN_TODO';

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
  } = useListados({
    fixedEstado: 'PENDIENTE,SEPARADO,ENTREGADO_A_PRODUCCION',
    customLimit: 1000,
    vistaContador,
  });

  const { departamentos, todasLasLineas } = useLineasProduccion();

  // ─── Desactivación visual de bloques por línea asignada ───────────────────
  const { isBotaDisabled, isAccesoriosDisabled } = useMemo(() => {
    if (user?.rol === 'SUPER_ADMIN' || user?.rol === 'ADMIN' || user?.rol === 'AUDITOR') {
      return { isBotaDisabled: false, isAccesoriosDisabled: false };
    }
    const lineas = user?.lineasAsignadas ?? [];
    if (lineas.length === 0) {
      return { isBotaDisabled: false, isAccesoriosDisabled: false };
    }
    const hasBota = lineas.some((l) => l.area === 'BOTA');
    const hasAccesorios = lineas.some((l) => l.area === 'ACCESORIOS');
    return {
      isBotaDisabled: !hasBota,
      isAccesoriosDisabled: !hasAccesorios,
    };
  }, [user]);

  // ─── Estado de modales y feedback ──────────────────────────────────────────
  const [selectedListado, setSelectedListado] = useState<ListadoItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formListado, setFormListado] = useState<ListadoItem | null>(null);
  const [isTransitionOpen, setIsTransitionOpen] = useState<boolean>(false);
  const [transitionAction, setTransitionAction] = useState<TransitionAction>('retroceder');
  const [transitionTipoFrente, setTransitionTipoFrente] = useState<TipoFrenteMaterial | undefined>(undefined);
  const [shouldReopenDetailOnTransitionClose, setShouldReopenDetailOnTransitionClose] = useState<boolean>(false);
  const [mutatingRows, setMutatingRows] = useState<Record<number, string | null>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [highlightedListadoId, setHighlightedListadoId] = useState<number | number[] | null>(null);
  const [entregandoListadoId, setEntregandoListadoId] = useState<number | null>(null);
  const [entregandoFrente, setEntregandoFrente] = useState<TipoFrenteMaterial | null>(null);
  const [descontandoListadoId, setDescontandoListadoId] = useState<number | number[] | null>(null);
  const [descontandoFrente, setDescontandoFrente] = useState<TipoFrenteMaterial | null>(null);

  // ─── Selección Múltiple y Operaciones Masivas (BOTA | ACCESORIOS) ──────────
  const [selectedBotaIds, setSelectedBotaIds] = useState<number[]>([]);
  const [selectedAccesoriosIds, setSelectedAccesoriosIds] = useState<number[]>([]);
  const [isBatchSubmitting, setIsBatchSubmitting] = useState<boolean>(false);
  const [batchModal, setBatchModal] = useState<{
    isOpen: boolean;
    area: 'BOTA' | 'ACCESORIOS';
    accion: 'separar' | 'descontar';
  }>({
    isOpen: false,
    area: 'BOTA',
    accion: 'descontar',
  });

  const [modalAccion, setModalAccion] = useState<{
    isOpen: boolean;
    listado: ListadoItem | null;
    tipoFrente: TipoFrenteMaterial;
    accion: 'separar' | 'entregar' | 'descontar';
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

  const handleOpenDetail = (listado: ListadoItem) => {
    setSelectedListado(listado);
    setIsDetailOpen(true);
  };

  const handleOpenCreate = () => {
    setFormListado(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (listado: ListadoItem) => {
    if (rol === 'AUDITOR' && listado.fechaRequeridaBloqueada) return;
    setFormListado(listado);
    setIsFormOpen(true);
  };

  const handleOpenRetrocederFrente = (listado: ListadoItem, tipoFrente?: TipoFrenteMaterial, fromDetail = false) => {
    setSelectedListado(listado);
    setTransitionTipoFrente(tipoFrente);
    setTransitionAction('retroceder');
    setShouldReopenDetailOnTransitionClose(fromDetail);
    setIsTransitionOpen(true);
  };

  const handleOpenCancelarListado = (listado: ListadoItem) => {
    setSelectedListado(listado);
    setTransitionTipoFrente(undefined);
    setTransitionAction('cancelar');
    setIsTransitionOpen(true);
  };

  // Solicitar confirmación para Entrega Afectada (SEPARADO)
  const handleRequestSepararFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'separar',
    });
  };

  // Solicitar confirmación para Regreso de Material (ENTREGADO)
  const handleRequestEntregarFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'entregar',
    });
  };

  // Solicitar confirmación para Descontar en Sistema (DESCONTADO)
  const handleRequestDescontarFrente = (listado: ListadoItem, tipoFrente: TipoFrenteMaterial) => {
    setModalAccion({
      isOpen: true,
      listado,
      tipoFrente,
      accion: 'descontar',
    });
  };

  const handleConfirmAccionIndividual = async () => {
    if (!modalAccion.listado) return;
    const { listado, tipoFrente, accion } = modalAccion;
    setMutatingRows((prev) => ({ ...prev, [listado.id]: accion }));
    try {
      if (accion === 'separar') {
        const res = await listadosApi.separar(listado.id, tipoFrente);
        if (res.success) {
          setModalAccion((prev) => ({ ...prev, isOpen: false }));
          showFeedback('success', `Entrega Afectada registrada para el listado ${listado.numeroListado}.`);
          setHighlightedListadoId(listado.id);
          setTimeout(() => setHighlightedListadoId((curr) => (curr === listado.id ? null : curr)), 3500);
          reloadListados();
        } else {
          showFeedback('error', res.message || 'Error al marcar Entrega Afectada.');
        }
      } else if (accion === 'entregar') {
        const res = await listadosApi.entregar(listado.id, tipoFrente);
        if (res.success) {
          setModalAccion((prev) => ({ ...prev, isOpen: false }));
          showFeedback(
            'success',
            `${TIPO_FRENTE_CONFIG[tipoFrente]?.nombre ?? tipoFrente} de listado ${listado.numeroListado}: Regreso de Material registrado.`,
          );
          setEntregandoListadoId(listado.id);
          setEntregandoFrente(tipoFrente);
          setTimeout(() => {
            setEntregandoListadoId((curr) => (curr === listado.id ? null : curr));
            setEntregandoFrente((curr) => (curr === tipoFrente ? null : curr));
            reloadListados();
          }, 2000);
        } else {
          showFeedback('error', res.message || 'Error al registrar Regreso de Material.');
        }
      } else {
        const res = await listadosApi.descontar(listado.id, tipoFrente);
        if (res.success) {
          setModalAccion((prev) => ({ ...prev, isOpen: false }));
          setDescontandoListadoId(listado.id);
          setDescontandoFrente(tipoFrente);
          showFeedback('success', `Listado ${listado.numeroListado} descontado en sistema con éxito.`);
          setTimeout(() => {
            setDescontandoListadoId((prev) => (prev === listado.id ? null : prev));
            setDescontandoFrente(null);
            reloadListados();
          }, 2000);
        } else {
          showFeedback('error', res.message || 'Error al descontar.');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al ejecutar la operación.';
      showFeedback('error', msg);
      reloadListados();
    } finally {
      setMutatingRows((prev) => ({ ...prev, [listado.id]: null }));
    }
  };

  // ─── 1. Todos los listados activos juntos ─────────────────────────────────
  const itemsTodosActivos = useMemo(() => {
    return items.filter((it) => {
      const isCurrentlyDescontando = Array.isArray(descontandoListadoId)
        ? descontandoListadoId.includes(it.id)
        : descontandoListadoId === it.id;

      if (it.estado === 'CANCELADO') return false;
      if (it.estado === 'DESCONTADO' && !isCurrentlyDescontando) return false;
      return true;
    });
  }, [items, descontandoListadoId]);

  // ─── 2. Listados por descontar (ya regresados a almacén: ENTREGADO) ──────
  const itemsPorDescontar = useMemo(() => {
    return items.filter((it) => isListadoPorDescontar(it, descontandoListadoId));
  }, [items, descontandoListadoId]);

  // ─── 3. Listados por afectar (PENDIENTE sin Entrega Afectada aún) ─────────
  const itemsPorAfectar = useMemo(() => {
    return items.filter((it) => isListadoPorAfectar(it));
  }, [items]);

  // Elementos a mostrar en la tabla única BOTA | ACCESORIOS según el tab activo
  const itemsParaTabla = useMemo(() => {
    if (activeTab === 'por-descontar') return itemsPorDescontar;
    if (activeTab === 'por-afectar') return itemsPorAfectar;
    return itemsTodosActivos;
  }, [activeTab, itemsPorDescontar, itemsPorAfectar, itemsTodosActivos]);

  const { botaItems, accesoriosItems, noClasificados } = useMemo(() => {
    return clasificarListadosPorArea(itemsParaTabla, todasLasLineas);
  }, [itemsParaTabla, todasLasLineas]);

  const isItemOperable = (item: ListadoItem): boolean => {
    const frentes = item.frentes ?? [];
    if (activeTab === 'por-afectar') {
      return canSeparar && frentes.some((f) => f.estado === 'PENDIENTE');
    }
    if (activeTab === 'por-descontar') {
      return canDescontar && frentes.some((f) => f.estado === 'ENTREGADO');
    }
    return (
      (canSeparar && frentes.some((f) => f.estado === 'PENDIENTE')) ||
      (canDescontar && frentes.some((f) => f.estado === 'ENTREGADO'))
    );
  };

  const handleToggleSelectBota = (id: number) => {
    const item = botaItems.find((i) => i.id === id);
    if (!item || !isItemOperable(item)) return;
    setSelectedBotaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleSelectAccesorios = (id: number) => {
    const item = accesoriosItems.find((i) => i.id === id);
    if (!item || !isItemOperable(item)) return;
    setSelectedAccesoriosIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectedBotaListados = useMemo(() => {
    return botaItems.filter((item) => selectedBotaIds.includes(item.id));
  }, [botaItems, selectedBotaIds]);

  const selectedAccesoriosListados = useMemo(() => {
    return accesoriosItems.filter((item) => selectedAccesoriosIds.includes(item.id));
  }, [accesoriosItems, selectedAccesoriosIds]);

  const botaEligibles = useMemo(() => {
    const separar = selectedBotaListados.filter((it) => it.frentes?.some((f) => f.estado === 'PENDIENTE'));
    const descontar = selectedBotaListados.filter((it) => it.frentes?.some((f) => f.estado === 'ENTREGADO'));
    return { separar, descontar };
  }, [selectedBotaListados]);

  const accesoriosEligibles = useMemo(() => {
    const separar = selectedAccesoriosListados.filter((it) => it.frentes?.some((f) => f.estado === 'PENDIENTE'));
    const descontar = selectedAccesoriosListados.filter((it) => it.frentes?.some((f) => f.estado === 'ENTREGADO'));
    return { separar, descontar };
  }, [selectedAccesoriosListados]);

  const handleConfirmBatchOperar = async ({
    tipoFrente,
    motivo,
  }: {
    tipoFrente: TipoFrenteMaterial;
    motivo?: string;
  }) => {
    const { area, accion } = batchModal;
    const eligibles =
      area === 'BOTA'
        ? accion === 'separar'
          ? botaEligibles.separar
          : botaEligibles.descontar
        : accion === 'separar'
          ? accesoriosEligibles.separar
          : accesoriosEligibles.descontar;

    const ids = eligibles.map((l) => l.id);
    if (ids.length === 0) {
      showFeedback('error', 'Ninguno de los listados seleccionados es elegible para esta operación.');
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
        showFeedback('error', res.message || 'Error al procesar listados en lote.');
        return;
      }

      const { procesados, fallidosCount, fallidos } = res.data;
      if (fallidosCount === 0) {
        showFeedback(
          'success',
          accion === 'separar'
            ? `Entrega Afectada registrada en ${procesados} listados.`
            : `Se descontaron ${procesados} listados en sistema con éxito.`,
        );
      } else {
        showFeedback('error', `Procesados: ${procesados}. ${fallidosCount} omitidos: ${fallidos[0]?.error ?? ''}`);
      }

      const exitososIds = res.data.exitosos.map((e) => e.id);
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
      } else {
        reloadListados();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado en operación masiva.';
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
          No tienes permiso para ver el módulo de Administración de Listados.
        </p>
      </div>
    );
  }

  const batchSelectedListados =
    batchModal.area === 'BOTA'
      ? batchModal.accion === 'separar'
        ? botaEligibles.separar
        : botaEligibles.descontar
      : batchModal.accion === 'separar'
        ? accesoriosEligibles.separar
        : accesoriosEligibles.descontar;

  return (
    <div className="space-y-4">
      {/* Encabezado con tabs sincronizados con ruta y botón Nuevo Listado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-app-surface border border-border shadow-2xs self-start flex-wrap">
          <button
            type="button"
            onClick={() => handleSelectTab('todo')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'todo'
                ? 'bg-marca-primario text-white shadow-2xs'
                : 'text-text-secondary hover:text-text-primary hover:bg-app-surface-muted'
            }`}
          >
            <span>Todo</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'todo'
                  ? 'bg-white/20 text-white'
                  : 'bg-app-surface-muted text-text-secondary'
              }`}
            >
              {itemsTodosActivos.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('por-afectar')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'por-afectar'
                ? 'bg-marca-primario text-white shadow-2xs'
                : 'text-text-secondary hover:text-text-primary hover:bg-app-surface-muted'
            }`}
          >
            <span>Por Afectar</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'por-afectar'
                  ? 'bg-white/20 text-white'
                  : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
              }`}
            >
              {itemsPorAfectar.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('por-descontar')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'por-descontar'
                ? 'bg-marca-primario text-white shadow-2xs'
                : 'text-text-secondary hover:text-text-primary hover:bg-app-surface-muted'
            }`}
          >
            <span>Por Descontar</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'por-descontar'
                  ? 'bg-white/20 text-white'
                  : 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
              }`}
            >
              {itemsPorDescontar.length}
            </span>
          </button>
        </div>

        {canCrear && (
          <Button
            variant="guardar"
            size="sm"
            icon="add_circle"
            onClick={handleOpenCreate}
            className="shrink-0 text-xs h-8 px-3 self-end sm:self-auto"
          >
            Nuevo Listado
          </Button>
        )}
      </div>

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

      {/* Discrepancias / No clasificados */}
      {noClasificados.length > 0 && !isLoading && (
        <div className="p-3 bg-warning-subtle border border-warning/30 rounded-xl text-xs text-warning-text flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon name="warning" size="xs" className="shrink-0" />
            <span>
              Hay {noClasificados.length} listado(s) con línea sin clasificación provisional ({noClasificados.map((i) => i.lineaProduccion.codigo).join(', ')}).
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

      {/* Barras Flotantes de Operaciones en Lote (BOTA / ACCESORIOS) */}
      {(selectedBotaListados.length > 0 || selectedAccesoriosListados.length > 0) && (
        <div className="sticky top-2 z-30 grid grid-cols-1 md:grid-cols-2 gap-3 py-1">
          {selectedBotaListados.length > 0 && (
            <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-app-surface border border-border/80 shadow-2xs gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-bold text-xs uppercase text-brand-primary tracking-wide">
                  <span>BOTA</span>
                  <span className="text-[11px] font-mono font-bold bg-cuadra-arena/60 text-text-primary px-1.5 py-0.2 rounded border border-border/60">
                    {selectedBotaListados.length}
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
                {canSeparar && botaEligibles.separar.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-orange-700 border-orange-300 hover:bg-orange-50 font-medium gap-1"
                    onClick={() => setBatchModal({ isOpen: true, area: 'BOTA', accion: 'separar' })}
                  >
                    <Icon name="check" size="12px" weight={800} />
                    Entrega Afectada ({botaEligibles.separar.length})
                  </Button>
                )}
                {canDescontar && botaEligibles.descontar.length > 0 && (
                  <Button
                    size="sm"
                    className="text-xs h-7 px-2.5 bg-purple-600 text-white hover:bg-purple-700 gap-1.5"
                    onClick={() => setBatchModal({ isOpen: true, area: 'BOTA', accion: 'descontar' })}
                  >
                    <Icon name="done_all" size="12px" weight={700} />
                    Descontar ({botaEligibles.descontar.length})
                  </Button>
                )}
              </div>
            </div>
          )}

          {selectedAccesoriosListados.length > 0 && (
            <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-app-surface border border-border/80 shadow-2xs gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-bold text-xs uppercase text-brand-secondary tracking-wide">
                  <span>ACCESORIOS</span>
                  <span className="text-[11px] font-mono font-bold bg-cuadra-arena/60 text-text-primary px-1.5 py-0.2 rounded border border-border/60">
                    {selectedAccesoriosListados.length}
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
                {canSeparar && accesoriosEligibles.separar.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 px-2.5 bg-app-surface text-orange-700 border-orange-300 hover:bg-orange-50 font-medium gap-1"
                    onClick={() => setBatchModal({ isOpen: true, area: 'ACCESORIOS', accion: 'separar' })}
                  >
                    <Icon name="check" size="12px" weight={800} />
                    Entrega Afectada ({accesoriosEligibles.separar.length})
                  </Button>
                )}
                {canDescontar && accesoriosEligibles.descontar.length > 0 && (
                  <Button
                    size="sm"
                    className="text-xs h-7 px-2.5 bg-purple-600 text-white hover:bg-purple-700 gap-1.5"
                    onClick={() => setBatchModal({ isOpen: true, area: 'ACCESORIOS', accion: 'descontar' })}
                  >
                    <Icon name="done_all" size="12px" weight={700} />
                    Descontar ({accesoriosEligibles.descontar.length})
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TABLA ÚNICA UNIFICADA (BOTA | ACCESORIOS) ────────────────────── */}
      <ListadosPendientesParalelaTable
        botaItems={botaItems}
        accesoriosItems={accesoriosItems}
        formatFecha={formatFecha}
        isLoading={isLoading}
        contadores={contadores}
        contadoresLoading={contadoresLoading}
        contadoresError={contadoresError}
        page={pagination.page}
        limit={pagination.limit}
        highlightedListadoId={highlightedListadoId}
        entregandoListadoId={entregandoListadoId}
        entregandoFrente={entregandoFrente}
        descontandoListadoId={descontandoListadoId}
        descontandoFrente={descontandoFrente}
        allowSelection={canSeparar || canDescontar}
        isItemOperable={isItemOperable}
        selectedBotaIds={selectedBotaIds}
        selectedAccesoriosIds={selectedAccesoriosIds}
        onToggleSelectBota={handleToggleSelectBota}
        onToggleSelectAccesorios={handleToggleSelectAccesorios}
        emptyMessage={
          activeTab === 'por-descontar'
            ? 'Sin listados por descontar'
            : activeTab === 'por-afectar'
              ? 'Sin listados pendientes por afectar'
              : 'Sin listados activos'
        }
        isBotaDisabled={isBotaDisabled}
        isAccesoriosDisabled={isAccesoriosDisabled}
        showDescontadoInLegend={activeTab !== 'por-afectar'}
        pagination={{
          currentPage: pagination.page,
          totalPages: pagination.totalPages,
          totalItems: pagination.total,
          itemsPerPage: pagination.limit,
          onPageChange: setPage,
        }}
        acciones={{
          onVerDetalle: handleOpenDetail,
          onEditar: handleOpenEdit,
          onSepararFrente: handleRequestSepararFrente,
          onEntregarFrente: handleRequestEntregarFrente,
          onDescontarFrente: handleRequestDescontarFrente,
          onRetrocederFrente: (listado, tipoFrente) => handleOpenRetrocederFrente(listado, tipoFrente, false),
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
        allowSeparar={canSeparar}
        onEdit={canEditar ? (listado) => {
          setIsDetailOpen(false);
          handleOpenEdit(listado);
        } : undefined}
        onRequestCancelar={canCancelar ? (listado) => {
          setIsDetailOpen(false);
          handleOpenCancelarListado(listado);
        } : undefined}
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
          } else {
            reloadListados();
          }
        }}
      />

      <ListadoFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setFormListado(null);
        }}
        listado={formListado}
        departamentos={departamentos}
        onSuccess={(saved) => {
          const isEdit = Boolean(formListado);
          const savedItems = Array.isArray(saved) ? saved : saved ? [saved] : [];
          showFeedback(
            'success',
            isEdit
              ? 'Listado actualizado correctamente.'
              : savedItems.length > 1
                ? `${savedItems.length} listados creados con éxito.`
                : 'Listado creado con éxito.',
          );
          const ids = savedItems.map((i) => i.id);
          if (ids.length > 0) {
            setHighlightedListadoId(ids);
            setTimeout(() => {
              setHighlightedListadoId(null);
            }, 5000);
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
          const msg =
            transitionAction === 'cancelar'
              ? `Listado ${updated.numeroListado} cancelado.`
              : `Operación completada en listado ${updated.numeroListado}.`;
          showFeedback('success', msg);
          reloadListados();
        }}
      />

      <ListadoAccionModal
        isOpen={modalAccion.isOpen}
        onClose={() => setModalAccion((prev) => ({ ...prev, isOpen: false }))}
        listado={modalAccion.listado}
        tipoFrente={modalAccion.tipoFrente}
        accion={modalAccion.accion}
        onConfirm={handleConfirmAccionIndividual}
        isSubmitting={Boolean(modalAccion.listado && mutatingRows[modalAccion.listado.id])}
      />

      <ListadoBatchAccionModal
        isOpen={batchModal.isOpen}
        onClose={() => setBatchModal((prev) => ({ ...prev, isOpen: false }))}
        selectedListados={batchSelectedListados}
        tipoFrente="DIRECTOS"
        availableFrentes={['DIRECTOS']}
        accion={batchModal.accion}
        onConfirm={handleConfirmBatchOperar}
        isSubmitting={isBatchSubmitting}
      />
    </div>
  );
}
