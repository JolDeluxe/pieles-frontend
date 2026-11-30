import { useState, useEffect, useCallback } from 'react';
import { listadosApi } from '../api/listados-api';
import type { AlmacenistaResumenItem } from '../types/listados.types';

export interface UseAlmacenistasReturn {
  almacenistas: AlmacenistaResumenItem[];
  isLoading: boolean;
  error: string | null;
  reloadAlmacenistas: () => Promise<void>;
}

export function useAlmacenistas(): UseAlmacenistasReturn {
  const [almacenistas, setAlmacenistas] = useState<AlmacenistaResumenItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAlmacenistas = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listadosApi.getAlmacenistas();
      if (res.success && Array.isArray(res.data)) {
        setAlmacenistas(res.data);
      } else {
        setAlmacenistas([]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al cargar almacenistas';
      setError(msg);
      setAlmacenistas([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAlmacenistas();
  }, [fetchAlmacenistas]);

  return {
    almacenistas,
    isLoading,
    error,
    reloadAlmacenistas: fetchAlmacenistas,
  };
}
