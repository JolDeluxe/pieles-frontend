import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';
import { resolveAssetUrl } from '@/lib/utils/asset-url';
import { usersApi } from '../api/users-api';
import { UsersNav } from '../components/users-nav';
import type { UserBirthdayItem } from '../types/users.types';

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

interface ParsedBirthdayItem extends UserBirthdayItem {
  monthIndex: number; // 0..11
  day: number; // 1..31
}

export function UsersBirthdaysPage(): ReactNode {
  const [birthdays, setBirthdays] = useState<UserBirthdayItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');

  const today = new Date();
  const currentMonthIndex = today.getMonth();
  const currentDay = today.getDate();

  const loadBirthdays = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await usersApi.getBirthdays();
      if (res.success && res.data) {
        setBirthdays(res.data);
      } else {
        setError(res.message || 'No se pudieron cargar los cumpleaños.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los cumpleaños.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadBirthdays();
  }, []);

  const parsedItems = useMemo<ParsedBirthdayItem[]>(() => {
    const q = search.trim().toLowerCase();
    return birthdays
      .map((u) => {
        const [, mStr, dStr] = u.fechaDeNacimiento.slice(0, 10).split('-');
        const monthIndex = Number(mStr) - 1;
        const day = Number(dStr);
        return { ...u, monthIndex, day };
      })
      .filter((u) => {
        if (Number.isNaN(u.monthIndex) || u.monthIndex < 0 || u.monthIndex > 11) return false;
        if (q && !u.nombre.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.monthIndex - b.monthIndex || a.day - b.day || a.nombre.localeCompare(b.nombre, 'es'));
  }, [birthdays, search]);

  const monthsToRender = useMemo(() => {
    const indices =
      selectedMonth === 'ALL'
        ? Array.from({ length: 12 }, (_, i) => i)
        : [Number(selectedMonth)];

    return indices.map((monthIndex) => ({
      monthIndex,
      monthName: MESES[monthIndex] ?? '',
      people: parsedItems.filter((p) => p.monthIndex === monthIndex),
    }));
  }, [parsedItems, selectedMonth]);

  return (
    <div className="space-y-4">
      <UsersNav />

      {/* Header y filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-app-surface border border-border rounded-xl p-4 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
            <Icon name="cake" size="20px" className="text-marca-acento" />
            Cumpleaños del año ({parsedItems.length})
          </h2>
          <p className="text-xs text-text-muted mt-0.5">
            Personal activo del departamento Pieles ordenado por mes y día.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative sm:w-56">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre..."
              className="h-9 text-xs"
            />
          </div>
          <Select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-9 text-xs sm:w-44"
          >
            <option value="ALL">Todos los meses</option>
            {MESES.map((mes, idx) => (
              <option key={mes} value={String(idx)}>
                {mes}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-app-surface border border-border rounded-xl p-4 space-y-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-app-surface border border-danger/30 rounded-xl p-6 text-center space-y-3">
          <p className="text-sm text-danger font-medium">{error}</p>
          <Button type="button" variant="outline" onClick={() => void loadBirthdays()}>
            Reintentar
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {monthsToRender.map(({ monthIndex, monthName, people }) => {
            const isCurrentMonth = monthIndex === currentMonthIndex;
            return (
              <section
                key={monthIndex}
                className={cn(
                  'bg-app-surface border rounded-xl p-4 shadow-2xs flex flex-col gap-3',
                  isCurrentMonth ? 'border-marca-acento/50 ring-1 ring-marca-acento/20' : 'border-border',
                )}
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-text-primary">
                      {monthName}
                    </h3>
                    {isCurrentMonth && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-marca-acento/15 text-marca-acento">
                        Mes actual
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-app-surface-muted text-text-secondary">
                    {people.length}
                  </span>
                </div>

                {people.length === 0 ? (
                  <p className="text-xs text-text-muted italic py-3 text-center">
                    Sin cumpleaños registrados en {monthName.toLowerCase()}.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {people.map((person) => {
                      const isToday = isCurrentMonth && person.day === currentDay;
                      const initials = person.nombre
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0])
                        .join('')
                        .toUpperCase();

                      return (
                        <li
                          key={person.id}
                          className={cn(
                            'flex items-center gap-3 rounded-lg p-2 border transition-colors',
                            isToday
                              ? 'bg-amber-500/10 border-amber-500/40'
                              : 'bg-app-surface-muted/30 border-border/50',
                          )}
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-marca-primario/10 text-marca-primario flex items-center justify-center text-xs font-bold shrink-0">
                            {person.fotoUrl ? (
                              <img src={resolveAssetUrl(person.fotoUrl) ?? ''} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <span>{initials}</span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-text-primary truncate">
                              {person.nombre}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              {String(person.day).padStart(2, '0')} de {monthName}
                            </p>
                          </div>

                          {isToday && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 shrink-0">
                              ¡Hoy!
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
