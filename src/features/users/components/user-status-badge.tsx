import { type ReactNode } from 'react';
import type {
  EstadoUsuario,
  AreaValeAuth,
  DepartamentoValeCatalogSimple,
} from '../types/users.types';

export function UserStatusBadge({ estado }: { estado: EstadoUsuario }): ReactNode {
  const isActivo = estado === 'ACTIVO';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
        isActivo
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
          : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          isActivo ? 'bg-emerald-500 shadow-xs' : 'bg-slate-400 dark:bg-slate-500'
        }`}
      />
      <span>{isActivo ? 'Activo' : 'Inactivo'}</span>
    </span>
  );
}

const ROL_CONFIG: Record<string, { label: string; badgeClass: string }> = {
  SUPER_ADMIN: {
    label: 'Super Admin',
    badgeClass: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30',
  },
  ADMIN: {
    label: 'Administrador',
    badgeClass: 'bg-cuadra-miel/15 text-cuadra-miel-hover dark:text-amber-300 border-cuadra-miel/30',
  },
  ALMACENISTA: {
    label: 'Almacenista',
    badgeClass: 'bg-sky-500/10 text-sky-800 dark:text-sky-300 border-sky-500/25',
  },
  AUDITOR: {
    label: 'Auditor',
    badgeClass: 'bg-purple-500/10 text-purple-800 dark:text-purple-300 border-purple-500/25',
  },
  VISUALIZADOR: {
    label: 'Visualizador',
    badgeClass: 'bg-indigo-500/10 text-indigo-800 dark:text-indigo-300 border-indigo-500/25',
  },
};

export function UserRoleBadge({ rolCodigo }: { rolCodigo?: string }): ReactNode {
  const code = (rolCodigo || '').toUpperCase();
  const config = ROL_CONFIG[code] || {
    label: rolCodigo || 'Sin rol',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${config.badgeClass}`}
    >
      {config.label}
    </span>
  );
}

export function UserLineasBadge({
  lineasAsignadas,
  rolCodigo,
  maxVisible = 2,
}: {
  lineasAsignadas?: { id: number; nombre: string; area?: string | null }[] | null;
  rolCodigo?: string;
  maxVisible?: number;
}): ReactNode {
  if (rolCodigo !== 'ALMACENISTA') {
    return <span className="text-text-muted text-xs">—</span>;
  }

  if (!lineasAsignadas || lineasAsignadas.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        Todas las líneas
      </span>
    );
  }

  const count = lineasAsignadas.length;
  const visible = lineasAsignadas.slice(0, maxVisible);
  const remaining = count - maxVisible;
  const allNames = lineasAsignadas.map((l) => l.nombre).join(', ');

  return (
    <div className="flex flex-wrap items-center gap-1 py-0.5" title={allNames}>
      {visible.map((l) => (
        <span
          key={l.id}
          className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-app-surface-muted/80 text-text-primary border border-border/80 whitespace-nowrap"
        >
          {l.nombre}
        </span>
      ))}
      {remaining > 0 && (
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-brand-primary/10 text-brand-primary border border-brand-primary/20 cursor-help"
          title={`+${remaining} líneas adicionales: ${lineasAsignadas.slice(maxVisible).map((l) => l.nombre).join(', ')}`}
        >
          +{remaining} más
        </span>
      )}
    </div>
  );
}

export function UserValesBadge({
  areasVale,
  departamentosValeAsignados,
  rolCodigo,
}: {
  areasVale?: AreaValeAuth[];
  departamentosValeAsignados?: DepartamentoValeCatalogSimple[];
  rolCodigo?: string;
}): ReactNode {
  const code = (rolCodigo || '').toUpperCase();

  const getCleanLabels = (): string[] => {
    if (code === 'SUPER_ADMIN') {
      return ['Acceso Total'];
    }

    if (code === 'ADMIN') {
      return ['Vales Depto.'];
    }

    if (code === 'AUDITOR') {
      return ['Auditoría / Descuento'];
    }

    if (code === 'VISUALIZADOR') {
      return ['Solo Lectura'];
    }

    if (code === 'ALMACENISTA') {
      const labels: string[] = [];
      const areas = areasVale ?? [];
      const deptos = departamentosValeAsignados ?? [];

      const hasBota = areas.includes('BOTA');
      const hasAcc = areas.includes('ACCESORIOS');
      const hasOtro = areas.includes('OTRO');

      if (hasBota && hasAcc && hasOtro) {
        labels.push('Todas las áreas');
      } else {
        if (hasBota) labels.push('Área BOTA');
        if (hasAcc) labels.push('Área ACCESORIOS');
        if (hasOtro) labels.push('Área OTRO');

        deptos.forEach((d) => {
          labels.push(`Depto. ${d.nombre}`);
        });
      }

      return labels;
    }

    return [];
  };

  const labels = getCleanLabels();

  if (labels.length === 0) {
    return (
      <span className="text-text-muted text-xs" title="Sin alcance asignado a vales">
        —
      </span>
    );
  }

  return (
    <ul className="space-y-0.5 py-1 text-xs">
      {labels.map((lbl) => (
        <li
          key={lbl}
          className="flex items-center gap-1.5 text-text-primary font-medium leading-tight"
        >
          <span className="w-1 h-1 rounded-full bg-text-muted shrink-0" />
          <span>{lbl}</span>
        </li>
      ))}
    </ul>
  );
}
