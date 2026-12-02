import { NavLink } from 'react-router';
import { ROUTES } from '@/app/router/route-paths';
import { cn } from '@/lib/utils/cn';
import { usePermissions } from '@/shared/hooks/use-permissions';
import { useLayoutUI } from '@/layouts/use-layout-ui';

interface TabItem {
  id: string;
  label: string;
  to: string;
  allowedRoles?: string[];
  isSeparated?: boolean;
}

const ALL_TABS: Record<string, TabItem> = {
  almacen: {
    id: 'almacen',
    label: 'Almacén',
    to: ROUTES.LISTADOS_ALMACEN,
  },
  pendientes: {
    id: 'pendientes',
    label: 'Pendientes',
    to: ROUTES.LISTADOS_PENDIENTES,
  },
  almacenistas: {
    id: 'almacenistas',
    label: 'Por Almacenistas',
    to: ROUTES.LISTADOS_ALMACENISTAS,
  },
  administracion: {
    id: 'administracion',
    label: 'Administración',
    to: ROUTES.LISTADOS_ADMINISTRACION,
  },
  historial: {
    id: 'historial',
    label: 'Historial',
    to: ROUTES.LISTADOS_HISTORIAL,
    isSeparated: true,
  },
};

/**
 * Barra de navegación interna del módulo Listados.
 * Usa NavLink para que el tab activo se marque automáticamente.
 * Filtra los tabs según los permisos efectivos del usuario.
 * Historial se muestra a la derecha, separado del bloque principal de tabs.
 */
export function ListadosNav({ className }: { className?: string }) {
  const { hasPermission, rol, isAdmin } = usePermissions();
  const { listadosPorAfectarCount, listadosPorDescontarCount } = useLayoutUI();

  const canVer = hasPermission('listado:ver');
  const canCrear = hasPermission('listado:crear');
  const canDescontar = hasPermission('listado:descontar');

  // Si no tiene permiso de ver, no hay pestañas de navegación de listados
  if (!canVer) {
    return null;
  }

  const isAlmacenista = rol === 'ALMACENISTA';
  const isAuditor = rol === 'AUDITOR';
  const isOnlyAdmin = rol === 'ADMIN';
  const isSuperAdmin = rol === 'SUPER_ADMIN';
  const isVisualizador = rol === 'VISUALIZADOR';

  const canVerAlmacen =
    !isAuditor &&
    !isOnlyAdmin &&
    !isVisualizador &&
    (isAlmacenista || isSuperAdmin || hasPermission('listado:entregar'));
  const canAuditar = !isAlmacenista && !isVisualizador && (canDescontar || isAuditor || isAdmin);
  const canVerPendientes = isAlmacenista || isSuperAdmin || isVisualizador;
  const canVerAdministracion = !isVisualizador && (canCrear || canAuditar);

  // Orden canónico basado en rol y permisos efectivos:
  // - Administración: AUDITOR, ADMIN, SUPER_ADMIN (oculta para ALMACENISTA y VISUALIZADOR)
  // - Almacén: ALMACENISTA y SUPER_ADMIN
  // - Pendientes: Solo ALMACENISTA, SUPER_ADMIN y VISUALIZADOR
  // - Por Almacenistas: Todos excepto ALMACENISTA
  // - Historial: Todos excepto ALMACENISTA y VISUALIZADOR
  const tabIds: string[] = [];
  if (canVerAdministracion) {
    tabIds.push('administracion');
  }
  if (canVerAlmacen) {
    tabIds.push('almacen');
  }
  if (canVerPendientes) {
    tabIds.push('pendientes');
  }
  if (!isAlmacenista) {
    tabIds.push('almacenistas');
  }
  if (!isAlmacenista && !isVisualizador) {
    tabIds.push('historial');
  }

  const visibleTabs: TabItem[] = tabIds
    .map((id) => ALL_TABS[id])
    .filter((t): t is TabItem => Boolean(t));

  // Si solo hay un tab visible (ej. ALMACENISTA con solo Pendientes), se oculta la barra de tabs redundante
  if (visibleTabs.length <= 1) {
    return null;
  }

  const mainTabs = visibleTabs.filter((t) => !t.isSeparated);
  const separatedTabs = visibleTabs.filter((t) => t.isSeparated);

  const renderTab = (tab: TabItem) => (
    <NavLink
      key={tab.id}
      to={tab.to}
      end
      className={({ isActive }) =>
        cn(
          'relative px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-colors outline-none tracking-wide',
          'focus-visible:ring-2 focus-visible:ring-border-focus rounded-t-md',
          isActive
            ? 'text-text-primary after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-0.5 after:bg-marca-secundario after:rounded-full'
            : 'text-text-muted hover:text-text-secondary',
        )
      }
    >
      <span className="inline-flex items-center gap-1.5">
        <span>{tab.label}</span>
        {tab.id === 'administracion' && canAuditar && (listadosPorAfectarCount > 0 || listadosPorDescontarCount > 0) && (
          <span className="inline-flex items-center gap-1">
            {listadosPorAfectarCount > 0 && (
              <span
                className="inline-flex items-center justify-center bg-yellow-500 text-slate-950 text-[10px] font-bold rounded-full min-w-4 h-4 px-1 shadow-2xs leading-none tabular-nums"
                title={`${listadosPorAfectarCount} por afectar`}
              >
                {listadosPorAfectarCount}
              </span>
            )}
            {listadosPorDescontarCount > 0 && (
              <span
                className="inline-flex items-center justify-center bg-purple-600 text-white text-[10px] font-bold rounded-full min-w-4 h-4 px-1 shadow-2xs leading-none tabular-nums"
                title={`${listadosPorDescontarCount} listos para descontar en ERP`}
              >
                {listadosPorDescontarCount}
              </span>
            )}
          </span>
        )}
      </span>
    </NavLink>
  );

  return (
    <nav
      role="tablist"
      aria-label="Secciones de Listados"
      className={cn('flex items-center justify-between border-b border-border', className)}
    >
      {/* Grupo principal: Administración, Pendientes, Auditoría */}
      <div className="flex gap-1 items-center">
        {mainTabs.map(renderTab)}
      </div>

      {/* Grupo ligeramente más alejado / a la derecha: Historial */}
      {separatedTabs.length > 0 && (
        <div className="flex gap-1 items-center ml-auto pl-6 border-l border-border/50">
          {separatedTabs.map(renderTab)}
        </div>
      )}
    </nav>
  );
}

