import { useState, useMemo, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { useListados } from '../../hooks/use-listados';
import { useAlmacenistas } from '../../hooks/use-almacenistas';
import { ListadosAlmacenistasGrid } from '../../components/listados-almacenistas-grid';
import { ListadoDetailModal } from '../../components/listado-detail-modal';
import type { ListadoItem } from '../../types/listados.types';

function formatFecha(fechaStr: string): string {
  if (!fechaStr) return '—';
  const solo = fechaStr.includes('T') ? fechaStr.slice(0, 10) : fechaStr;
  const [year, month, day] = solo.split('-');
  if (!year || !month || !day) return fechaStr;
  return `${day}/${month}/${year}`;
}

export function ListadosAlmacenistasPage(): ReactNode {
  const {
    items: itemsListados,
    isLoading: isLoadingListados,
    error: errorListados,
    reloadListados,
    highlightedIds,
    entregandoIds,
    descontandoIds,
  } = useListados({
    fixedEstado: 'PENDIENTE,EN_PROCESO,SEPARADO',
    modoGlobal: true,
    customLimit: 1000,
  });

  const {
    almacenistas,
    isLoading: isLoadingAlmacenistas,
    error: errorAlmacenistas,
    reloadAlmacenistas,
  } = useAlmacenistas();

  const [selectedListado, setSelectedListado] = useState<ListadoItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);

  const itemsListadosAlmacen = useMemo(() => {
    return itemsListados.filter((item) => {
      if (entregandoIds.includes(item.id) || descontandoIds.includes(item.id)) {
        return true;
      }
      if (
        (item.estado as string) === 'CANCELADO' ||
        (item.estado as string) === 'ENTREGADO_A_PRODUCCION' ||
        (item.estado as string) === 'DESCONTADO'
      ) {
        return false;
      }
      if (item.frentes && item.frentes.length > 0) {
        return item.frentes.some((f) => f.estado === 'PENDIENTE' || f.estado === 'SEPARADO');
      }
      return (item.estado as string) === 'PENDIENTE' || (item.estado as string) === 'EN_PROCESO' || (item.estado as string) === 'SEPARADO';
    });
  }, [itemsListados, entregandoIds, descontandoIds]);

  const handleOpenDetail = (item: ListadoItem) => {
    setSelectedListado(item);
    setIsDetailOpen(true);
  };

  const handleReloadAll = async () => {
    await Promise.all([reloadListados(), reloadAlmacenistas()]);
  };

  return (
    <div className="space-y-4">
      {(errorListados || errorAlmacenistas) && (
        <div className="p-3.5 rounded-xl bg-danger/10 border border-danger/20 text-danger text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon name="error" size="sm" />
            <span>{errorListados || errorAlmacenistas}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleReloadAll()}>
            Reintentar
          </Button>
        </div>
      )}

      <ListadosAlmacenistasGrid
        almacenistas={almacenistas}
        listadosPendientes={itemsListadosAlmacen}
        formatFecha={formatFecha}
        isLoading={isLoadingListados || isLoadingAlmacenistas}
        onSelectListado={handleOpenDetail}
        highlightedIds={highlightedIds}
        entregandoIds={entregandoIds}
        descontandoIds={descontandoIds}
      />

      <ListadoDetailModal
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedListado(null);
        }}
        listado={selectedListado}
        onListadoUpdated={() => void reloadListados()}
      />
    </div>
  );
}
