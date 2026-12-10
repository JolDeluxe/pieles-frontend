import { NavLink } from 'react-router';
import { ROUTES } from '@/app/router/route-paths';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils/cn';

const USER_TABS = [
  { id: 'usuarios', label: 'Usuarios', icon: 'group', to: ROUTES.USUARIOS },
  { id: 'cumpleanos', label: 'Cumpleaños', icon: 'cake', to: ROUTES.USUARIOS_CUMPLEANOS },
] as const;

export function UsersNav({ className }: { className?: string }) {
  return (
    <nav
      role="tablist"
      aria-label="Secciones de Usuarios"
      className={cn('flex items-center gap-1 border-b border-border mb-4', className)}
    >
      {USER_TABS.map((tab) => (
        <NavLink
          key={tab.id}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              'relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-colors outline-none tracking-wide',
              'focus-visible:ring-2 focus-visible:ring-border-focus rounded-t-md',
              isActive
                ? 'text-text-primary after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-0.5 after:bg-marca-secundario after:rounded-full'
                : 'text-text-muted hover:text-text-secondary',
            )
          }
        >
          <Icon name={tab.icon} size="16px" />
          <span>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
