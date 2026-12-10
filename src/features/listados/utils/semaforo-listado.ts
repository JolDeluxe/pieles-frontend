export type EstadoSemaforoListado = 'ROJO' | 'AMARILLO' | 'VERDE';

function obtenerDiaCalendario(valor: string): number | null {
  const soloFecha = valor.includes('T') ? valor.slice(0, 10) : valor;
  const [year, month, day] = soloFecha.split('-').map(Number);
  if (!year || !month || !day) return null;

  const fecha = new Date(Date.UTC(year, month - 1, day));
  if (fecha.toISOString().slice(0, 10) !== soloFecha) return null;
  return Math.floor(fecha.getTime() / 86_400_000);
}

export function obtenerFechaLocalReferencia(fecha = new Date()): string {
  const year = fecha.getFullYear();
  const month = String(fecha.getMonth() + 1).padStart(2, '0');
  const day = String(fecha.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calcularSemaforoListado(
  fechaRequerida: string,
  diasTolerancia = 3,
  estaDescontado = false,
  fechaReferencia = obtenerFechaLocalReferencia(),
): EstadoSemaforoListado {
  if (estaDescontado) return 'VERDE';

  const diaRequerido = obtenerDiaCalendario(fechaRequerida);
  const diaReferencia = obtenerDiaCalendario(fechaReferencia);
  if (diaRequerido === null || diaReferencia === null) return 'VERDE';

  const diasTranscurridos = diaReferencia - diaRequerido;
  if (diasTranscurridos >= diasTolerancia) return 'ROJO';
  if (diasTranscurridos === diasTolerancia - 1) return 'AMARILLO';
  return 'VERDE';
}
