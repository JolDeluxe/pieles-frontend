import { useState, useEffect, useMemo, type ReactNode, type FormEvent } from 'react';
import { Modal, ModalHeader, ModalBody, ModalFooter } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Icon } from '@/components/ui/icon';
import { resolveAssetUrl } from '@/lib/utils/asset-url';
import { Spinner } from '@/components/ui/spinner';
import { usersApi } from '../api/users-api';
import type {
  UsuarioItem,
  CreateUserInput,
  UpdateUserInput,
  RolSimple,
  DepartamentoSimple,
  LineaProduccionSimple,
  DepartamentoValeCatalogSimple,
  PermisoSimple,
  AreaValeAuth,
  AccionExcepcionPermiso,
  TipoAsignacionLinea,
} from '../types/users.types';

import { useAuth } from '@/features/auth/hooks/use-auth';

const MESES_NACIMIENTO = [
  { valor: '01', nombre: 'Enero' },
  { valor: '02', nombre: 'Febrero' },
  { valor: '03', nombre: 'Marzo' },
  { valor: '04', nombre: 'Abril' },
  { valor: '05', nombre: 'Mayo' },
  { valor: '06', nombre: 'Junio' },
  { valor: '07', nombre: 'Julio' },
  { valor: '08', nombre: 'Agosto' },
  { valor: '09', nombre: 'Septiembre' },
  { valor: '10', nombre: 'Octubre' },
  { valor: '11', nombre: 'Noviembre' },
  { valor: '12', nombre: 'Diciembre' },
] as const;

type FechaNacimientoPartes = { dia: string; mes: string; anio: string };

function obtenerPartesFechaNacimiento(fecha?: string | null): FechaNacimientoPartes {
  if (!fecha) return { dia: '', mes: '', anio: '' };
  const [anio = '', mes = '', dia = ''] = fecha.slice(0, 10).split('-');
  return { dia, mes, anio };
}

export interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UsuarioItem | null; // If null => create mode, else edit mode
  roles: RolSimple[];
  departamentos: DepartamentoSimple[];
  permisos?: PermisoSimple[];
  onSuccess: () => void;
}

/** Metadatos amigables para presentar permisos comprensibles al SUPER_ADMIN */
const PERMISOS_INFO: Record<string, { nombre: string; descripcion: string; categoria: string }> = {
  // Vales de materia prima
  'vale:ver': {
    nombre: 'Ver Vales',
    descripcion: 'Consultar tableros, vales pendientes, detalle e historial',
    categoria: 'Vales de Materia Prima',
  },
  'vale:crear': {
    nombre: 'Crear Vales',
    descripcion: 'Registrar nuevos vales de materia prima en el sistema',
    categoria: 'Vales de Materia Prima',
  },
  'vale:editar': {
    nombre: 'Editar Vales',
    descripcion: 'Modificar datos operativos de un vale mientras esté Pendiente',
    categoria: 'Vales de Materia Prima',
  },
  'vale:separar': {
    nombre: 'Separar Vales',
    descripcion: 'Confirmar separación de materiales del vale en almacén',
    categoria: 'Vales de Materia Prima',
  },
  'vale:entregar': {
    nombre: 'Entregar Vales',
    descripcion: 'Registrar entrega física de materiales al departamento solicitante',
    categoria: 'Vales de Materia Prima',
  },
  'vale:cancelar': {
    nombre: 'Cancelar Vales',
    descripcion: 'Anular un vale no entregado (Pendiente/Separado) con motivo obligatorio',
    categoria: 'Vales de Materia Prima',
  },
  'vale:descontar': {
    nombre: 'Descontar Vales',
    descripcion: 'Auditar y validar el descuento contable de inventario en ERP',
    categoria: 'Vales de Materia Prima',
  },
  'vale:retroceder': {
    nombre: 'Retroceder Operación de Vales',
    descripcion: 'Regresar un paso operativo (Entregado → Separado o Separado → Pendiente)',
    categoria: 'Vales de Materia Prima',
  },
  'vale:retroceder_descuento': {
    nombre: 'Revertir Descuento de Vales',
    descripcion: 'Reabrir un vale Descontado de vuelta a Entregado en auditoría',
    categoria: 'Vales de Materia Prima',
  },

  // Listados de producción
  'listado:ver': {
    nombre: 'Ver Listados',
    descripcion: 'Consultar tableros, listados de producción y frentes de surtido',
    categoria: 'Listados de Producción',
  },
  'listado:crear': {
    nombre: 'Crear Listados',
    descripcion: 'Registrar o cargar nuevos listados de producción para surtido',
    categoria: 'Listados de Producción',
  },
  'listado:editar': {
    nombre: 'Editar Listados',
    descripcion: 'Modificar datos de un listado mientras esté en estado Pendiente',
    categoria: 'Listados de Producción',
  },
  'listado:separar': {
    nombre: 'Separar Listados',
    descripcion: 'Marcar frentes de listado como separados físicamente en almacén',
    categoria: 'Listados de Producción',
  },
  'listado:entregar': {
    nombre: 'Entregar Listados',
    descripcion: 'Registrar la entrega de frentes a las líneas de producción',
    categoria: 'Listados de Producción',
  },
  'listado:cancelar': {
    nombre: 'Cancelar Listados',
    descripcion: 'Anular un listado operativo con justificación antes de su entrega',
    categoria: 'Listados de Producción',
  },
  'listado:retroceder': {
    nombre: 'Retroceder Listados',
    descripcion: 'Regresar frentes a un estado previo para correcciones con motivo',
    categoria: 'Listados de Producción',
  },
  'listado:descontar': {
    nombre: 'Descontar Listados',
    descripcion: 'Validar y registrar el descuento final de inventario en ERP',
    categoria: 'Listados de Producción',
  },

  // Usuarios y accesos
  'usuario:ver': {
    nombre: 'Ver Usuarios',
    descripcion: 'Consultar el catálogo de usuarios, fichas y estados',
    categoria: 'Usuarios y Seguridad',
  },
  'usuario:crear': {
    nombre: 'Crear Usuarios',
    descripcion: 'Dar de alta nuevos usuarios y colaboradores en el sistema',
    categoria: 'Usuarios y Seguridad',
  },
  'usuario:editar': {
    nombre: 'Editar Usuarios',
    descripcion: 'Modificar perfiles, roles, líneas y departamentos de usuarios',
    categoria: 'Usuarios y Seguridad',
  },
  'usuario:eliminar': {
    nombre: 'Desactivar Usuarios',
    descripcion: 'Suspender o dar de baja lógicamente cuentas de usuario',
    categoria: 'Usuarios y Seguridad',
  },
  'usuario:password:ver': {
    nombre: 'Revelar Contraseña',
    descripcion: 'Capacidad administrativa reversible para soporte de contraseñas',
    categoria: 'Usuarios y Seguridad',
  },

  // Catálogos y Sistema
  'departamento:ver': {
    nombre: 'Ver Catálogos',
    descripcion: 'Consultar departamentos y líneas de producción activas',
    categoria: 'Catálogos y Sistema',
  },
  'departamento:administrar': {
    nombre: 'Administrar Líneas / Maquilas',
    descripcion: 'Crear, editar y organizar líneas de producción y maquilas',
    categoria: 'Catálogos y Sistema',
  },
  'rol:ver': {
    nombre: 'Ver Roles',
    descripcion: 'Consultar roles y permisos base del sistema',
    categoria: 'Catálogos y Sistema',
  },
  'permiso:ver': {
    nombre: 'Ver Permisos',
    descripcion: 'Consultar la matriz de capacidades y permisos',
    categoria: 'Catálogos y Sistema',
  },
  'permiso:administrar': {
    nombre: 'Administrar Permisos',
    descripcion: 'Asignar o modificar excepciones avanzadas de permisos',
    categoria: 'Catálogos y Sistema',
  },
  'registro_sistema:ver': {
    nombre: 'Ver Bitácora de Auditoría',
    descripcion: 'Consultar el registro de eventos y auditoría del sistema',
    categoria: 'Catálogos y Sistema',
  },
};

const CATEGORIAS_ORDEN = [
  'Listados de Producción',
  'Usuarios y Seguridad',
  'Catálogos y Sistema',
];

export function UserFormModal({
  isOpen,
  onClose,
  user,
  roles,
  departamentos,
  permisos = [],
  onSuccess,
}: UserFormModalProps): ReactNode {
  const { currentUser } = useAuth();
  const isSuperAdminUser = currentUser?.rol === 'SUPER_ADMIN';

  // Si no es SUPER_ADMIN, excluir rigurosamente el rol SUPER_ADMIN de las opciones
  const availableRoles = isSuperAdminUser
    ? roles
    : roles.filter((r) => r.codigo !== 'SUPER_ADMIN');

  const isEditing = Boolean(user);

  const [nombre, setNombre] = useState<string>('');
  const [fechaNacimientoPartes, setFechaNacimientoPartes] = useState<FechaNacimientoPartes>({ dia: '', mes: '', anio: '' });
  const fechaDeNacimiento = fechaNacimientoPartes.anio && fechaNacimientoPartes.mes && fechaNacimientoPartes.dia
    ? `${fechaNacimientoPartes.anio}-${fechaNacimientoPartes.mes}-${fechaNacimientoPartes.dia}`
    : '';
  const hayFechaNacimientoParcial = Object.values(fechaNacimientoPartes).some(Boolean)
    && Object.values(fechaNacimientoPartes).some((parte) => !parte);
  const [fechaHoy] = useState(() => new Date());
  const anioActual = fechaHoy.getFullYear();
  const mesActual = fechaHoy.getMonth() + 1;
  const diaActual = fechaHoy.getDate();
  const aniosNacimiento = useMemo(
    () => Array.from({ length: anioActual - 1899 }, (_, index) => String(anioActual - index)),
    [anioActual],
  );
  const diasEnMesSeleccionado = fechaNacimientoPartes.mes
    ? new Date(Number(fechaNacimientoPartes.anio || 2000), Number(fechaNacimientoPartes.mes), 0).getDate()
    : 31;
  const maximoDiaPermitido = fechaNacimientoPartes.anio === String(anioActual)
    ? (Number(fechaNacimientoPartes.mes) < mesActual
        ? diasEnMesSeleccionado
        : Number(fechaNacimientoPartes.mes) === mesActual ? diaActual : 0)
    : diasEnMesSeleccionado;
  const diasNacimiento = Array.from({ length: maximoDiaPermitido }, (_, index) => String(index + 1).padStart(2, '0'));
  const [password, setPassword] = useState<string>('');
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [eliminarFoto, setEliminarFoto] = useState<boolean>(false);
  const [rolId, setRolId] = useState<number>(0);
  const [departamentoId, setDepartamentoId] = useState<number | undefined>(undefined);
  const [lineasConfigMap, setLineasConfigMap] = useState<Record<number, TipoAsignacionLinea>>({});
  const [modoLineas, setModoLineas] = useState<'TODAS' | 'ESPECIFICAS' | 'SIN_LINEAS'>('TODAS');

  // Alcance acumulativo del módulo VALES
  const [areasVale, setAreasVale] = useState<AreaValeAuth[]>([]);
  const [departamentosValeIds, setDepartamentosValeIds] = useState<number[]>([]);

  // Excepciones de permisos individuales (CONCEDER / DENEGAR)
  const [excepcionesMap, setExcepcionesMap] = useState<Record<number, AccionExcepcionPermiso>>({});
  const [showExcepciones, setShowExcepciones] = useState<boolean>(false);

  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Resolver el departamento PIELES como departamento único del sistema
  const pielesDepto = useMemo(
    () =>
      departamentos.find((d) => d.codigo === 'PIELES') ||
      departamentos.find((d) => d.codigo !== 'MATERIA_PRIMA') ||
      departamentos[0],
    [departamentos],
  );

  // Available lines based on PIELES department (or all non-MP departments)
  const availableLines: (LineaProduccionSimple & { area?: string })[] = useMemo(() => {
    if (pielesDepto?.lineasProduccion && pielesDepto.lineasProduccion.length > 0) {
      return pielesDepto.lineasProduccion;
    }
    return departamentos
      .filter((d) => d.codigo !== 'MATERIA_PRIMA')
      .flatMap((d) => d.lineasProduccion || []);
  }, [departamentos, pielesDepto]);

  // Available departamentos operativos de Vales based on selected department
  const availableDepartamentosVale: DepartamentoValeCatalogSimple[] = departamentoId
    ? departamentos.find((d) => d.id === departamentoId)?.departamentosVale || []
    : departamentos.flatMap((d) => d.departamentosVale || []);

  const selectedRole = availableRoles.find((r) => r.id === rolId);
  const isAlmacenista = selectedRole?.codigo === 'ALMACENISTA';

  // Sync form values on open / change user
  useEffect(() => {
    if (isOpen) {
      const targetPielesId = pielesDepto?.id || currentUser?.departamentoId || departamentos[0]?.id;
      if (user) {
        setNombre(user.nombre);
        setFechaNacimientoPartes(obtenerPartesFechaNacimiento(user.fechaDeNacimiento));
        setPassword('');
        setFotoFile(null);
        setFotoPreview(resolveAssetUrl(user.fotoUrl) || null);
        setEliminarFoto(false);
        setRolId(user.rol.id);
        setDepartamentoId(
          user.departamento?.codigo === 'MATERIA_PRIMA'
            ? targetPielesId
            : (user.departamento?.id ?? targetPielesId),
        );
        const fallbackModo =
          user.tipoSurtidoAlmacen?.toUpperCase() === 'SIN_LINEAS' ? 'SIN_LINEAS' : 'TODAS';
        if (user.lineasAsignadas && user.lineasAsignadas.length > 0 && fallbackModo !== 'SIN_LINEAS') {
          const activeLinesIds = new Set(availableLines.map((l) => l.id));
          const map: Record<number, TipoAsignacionLinea> = {};
          user.lineasAsignadas
            .filter((l) => activeLinesIds.has(l.id))
            .forEach((l) => {
              map[l.id] = l.tipoAsignacion ?? 'TITULAR';
            });
          setLineasConfigMap(map);
          setModoLineas(Object.keys(map).length > 0 ? 'ESPECIFICAS' : 'TODAS');
        } else {
          setLineasConfigMap({});
          setModoLineas(fallbackModo);
        }

        setAreasVale(user.areasVale ?? []);
        setDepartamentosValeIds(
          user.departamentosValeAsignados ? user.departamentosValeAsignados.map((d) => d.id) : [],
        );

        // Cargar detalle completo del usuario para hidratar excepciones de permisos si existen
        setExcepcionesMap({});
        setShowExcepciones(false);
        usersApi
          .getUserById(user.id)
          .then((res) => {
            if (res.success && res.data) {
              if (res.data.areasVale) setAreasVale(res.data.areasVale);
              if (res.data.departamentosValeAsignados) {
                setDepartamentosValeIds(res.data.departamentosValeAsignados.map((d) => d.id));
              }
              if (res.data.excepcionesPermiso && res.data.excepcionesPermiso.length > 0) {
                const map: Record<number, AccionExcepcionPermiso> = {};
                res.data.excepcionesPermiso.forEach((exc) => {
                  map[exc.permisoId] = exc.accion;
                });
                setExcepcionesMap(map);
                setShowExcepciones(true);
              }
            }
          })
          .catch(() => {
            // Silencioso: conserva datos base de la fila
          });
      } else {
        setNombre('');
        setFechaNacimientoPartes({ dia: '', mes: '', anio: '' });
        setPassword('');
        setFotoFile(null);
        setFotoPreview(null);
        setEliminarFoto(false);
        const defaultRol = availableRoles.find((r) => r.codigo !== 'SUPER_ADMIN') || availableRoles[0];
        setRolId(defaultRol?.id || 0);

        const defaultDeptoId = pielesDepto?.id || currentUser?.departamentoId || departamentos[0]?.id;
        setDepartamentoId(defaultDeptoId);

        setLineasConfigMap({});
        setModoLineas('TODAS');
        setAreasVale([]);
        setDepartamentosValeIds([]);
        setExcepcionesMap({});
        setShowExcepciones(false);
      }
      setShowPassword(false);
      setIsSubmitting(false);
      setError(null);
    }
  }, [isOpen, user?.id]);

  const handleRoleChange = (newRolId: number) => {
    setRolId(newRolId);
    const newRole = roles.find((r) => r.id === newRolId);
    if (newRole?.codigo === 'ALMACENISTA') {
      // mantiene lineas
    } else {
      setLineasConfigMap({});
      setAreasVale([]);
      setDepartamentosValeIds([]);
    }
  };

  const handleFechaNacimientoParte = (parte: keyof FechaNacimientoPartes, valor: string) => {
    setError(null);
    setFechaNacimientoPartes((actual) => {
      const siguiente = { ...actual, [parte]: valor };
      if (
        siguiente.anio === String(anioActual)
        && Number(siguiente.mes) > mesActual
        && (parte === 'anio' || parte === 'mes')
      ) {
        siguiente.mes = '';
        siguiente.dia = '';
      }

      if (siguiente.mes && siguiente.dia) {
        const diasDelMes = new Date(Number(siguiente.anio || 2000), Number(siguiente.mes), 0).getDate();
        const limiteHoy = siguiente.anio === String(anioActual) && Number(siguiente.mes) === mesActual
          ? diaActual
          : diasDelMes;
        const ultimoDia = Math.min(diasDelMes, limiteHoy);
        if (Number(siguiente.dia) > ultimoDia) {
          siguiente.dia = String(ultimoDia).padStart(2, '0');
        }
      }

      return siguiente;
    });
  };

  /**
   * Ciclo de asignación de línea con un clic:
   * - No asignada -> TITULAR (Línea propia: se proyecta en su tablero y la opera)
   * - TITULAR -> APOYO (Línea de apoyo: solo permiso para separar/recibir, sin proyectarse en su tablero)
   * - APOYO -> No asignada
   */
  const handleToggleLinea = (id: number) => {
    setLineasConfigMap((prev) => {
      const current = prev[id];
      const next = { ...prev };
      if (!current) {
        next[id] = 'TITULAR';
      } else if (current === 'TITULAR') {
        next[id] = 'APOYO';
      } else {
        delete next[id];
      }
      return next;
    });
  };

  const handleCyclePermisoExcepcion = (permiso: PermisoSimple, isBase: boolean) => {
    setExcepcionesMap((prev) => {
      const current = prev[permiso.id];
      const next = { ...prev };
      if (isBase) {
        // Si el rol ya lo incluye por defecto: alternar entre Heredado (undefined) y DENEGAR
        if (current === 'DENEGAR') {
          delete next[permiso.id];
        } else {
          next[permiso.id] = 'DENEGAR';
        }
      } else {
        // Si el rol NO lo incluye por defecto: alternar entre No asignado (undefined) y CONCEDER
        if (current === 'CONCEDER') {
          delete next[permiso.id];
        } else {
          next[permiso.id] = 'CONCEDER';
        }
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (hayFechaNacimientoParcial) {
      setError('Completa día, mes y año de nacimiento, o deja los tres campos vacíos.');
      return;
    }
    setIsSubmitting(true);
    setError(null);

    try {
      const lineasConfig = isAlmacenista && modoLineas === 'ESPECIFICAS'
        ? Object.entries(lineasConfigMap).map(([lidStr, tipo]) => ({
            lineaProduccionId: Number(lidStr),
            tipoAsignacion: tipo,
          }))
        : [];
      const lineas = lineasConfig.map((c) => c.lineaProduccionId);
      const rolCodigo = selectedRole?.codigo;
      const tipoSurtidoCalculado =
        rolCodigo === 'ALMACENISTA'
          ? modoLineas === 'SIN_LINEAS'
            ? 'SIN_LINEAS'
            : 'TODOS'
          : null;
      const tipoMaterialAuditorCalculado = rolCodigo === 'AUDITOR' ? 'TODOS' : null;

      const activeDeptoValeIdsSet = new Set(availableDepartamentosVale.map((d) => d.id));
      const deptosValeValidos = isAlmacenista
        ? departamentosValeIds.filter((id) => activeDeptoValeIdsSet.has(id))
        : [];
      const areasValeValidas = isAlmacenista ? areasVale : [];

      const excepcionesArray = Object.entries(excepcionesMap).map(([permIdStr, accion]) => ({
        permisoId: Number(permIdStr),
        accion,
      }));

      if (isEditing && user) {
        const payload: UpdateUserInput = {
          nombre: nombre.trim(),
          fechaDeNacimiento: fechaDeNacimiento || null,
          rolId,
          departamentoId: departamentoId || undefined,
          tipoSurtidoAlmacen: tipoSurtidoCalculado,
          tipoMaterialAuditor: tipoMaterialAuditorCalculado,
          lineaProduccionIds: lineas,
          lineasAsignadas: lineas,
          lineasConfig,
          areasVale: areasValeValidas,
          departamentosValeIds: deptosValeValidos,
          excepciones: excepcionesArray,
        };
        if (password && password.trim() !== '') {
          payload.password = password.trim();
        }

        const res = await usersApi.updateUser(user.id, payload);
        if (res.success) {
          // Si se seleccionó subir nueva foto
          if (fotoFile) {
            await usersApi.uploadAvatar(user.id, fotoFile);
          } else if (eliminarFoto && user.fotoUrl) {
            await usersApi.deleteAvatar(user.id);
          }

          onSuccess();
          onClose();
        } else {
          setError(res.message || 'Error al actualizar el usuario.');
        }
      } else {
        const payload: CreateUserInput = {
          nombre: nombre.trim(),
          fechaDeNacimiento: fechaDeNacimiento || null,
          password: password && password.trim() !== '' ? password.trim() : undefined,
          rolId,
          departamentoId: departamentoId || undefined,
          tipoSurtidoAlmacen: tipoSurtidoCalculado,
          tipoMaterialAuditor: tipoMaterialAuditorCalculado,
          lineaProduccionIds: lineas,
          lineasAsignadas: lineas,
          lineasConfig,
          areasVale: areasValeValidas,
          departamentosValeIds: deptosValeValidos,
          excepciones: excepcionesArray.length > 0 ? excepcionesArray : undefined,
        };

        const res = await usersApi.createUser(payload);
        if (res.success && res.data) {
          if (fotoFile) {
            await usersApi.uploadAvatar(res.data.id, fotoFile);
          }
          onSuccess();
          onClose();
        } else {
          setError(res.message || 'Error al crear el usuario.');
        }
      }
    } catch (err: unknown) {
      const apiErr = err as { body?: { message?: string; errors?: Array<{ message: string }> } };
      if (apiErr?.body?.errors && Array.isArray(apiErr.body.errors)) {
        const det = apiErr.body.errors.map((e) => e.message).join('. ');
        setError(`${apiErr.body.message || 'Error de validación'}: ${det}`);
      } else if (apiErr?.body?.message) {
        setError(apiErr.body.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Error inesperado al guardar usuario.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const permisosBaseRol = new Set(selectedRole?.permisosBase ?? []);
  const excepcionesCount = Object.keys(excepcionesMap).length;

  // Agrupar permisos por categorías comprensibles
  const permisosPorCategoria = useMemo(() => {
    const map: Record<string, PermisoSimple[]> = {};
    permisos.forEach((p) => {
      const meta = PERMISOS_INFO[p.codigo];
      const cat = meta?.categoria || (p.modulo ? p.modulo.toUpperCase() : 'Catálogos y Sistema');
      if (!map[cat]) map[cat] = [];
      map[cat].push(p);
    });
    return map;
  }, [permisos]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-xl">
      <ModalHeader
        title={isEditing ? 'Editar Usuario' : 'Nuevo Usuario'}
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} autoComplete="off" className="flex flex-col flex-1 overflow-hidden">
        {/* Fake inputs to prevent browser autofill heuristics */}
        <input type="text" style={{ display: 'none' }} aria-hidden="true" />
        <input type="password" style={{ display: 'none' }} aria-hidden="true" />
        <ModalBody className="space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
          <p className="text-xs text-text-secondary -mt-2">
            {isEditing
              ? 'Modifica los datos del usuario, rol de permisos, departamento y segmentación operativa.'
              : 'Completa la información para dar de alta a un nuevo integrante del sistema.'}
          </p>

          {/* Foto de perfil del Usuario */}
          <div className="flex items-center gap-4 p-3 bg-app-surface-muted/40 rounded-xl border border-border/60">
            <div className="relative group shrink-0">
              {fotoPreview && !eliminarFoto ? (
                <img
                  src={fotoPreview}
                  alt="Vista previa"
                  className="w-16 h-16 rounded-full object-cover border-2 border-marca-primario/30 shadow-2xs"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-marca-primario/10 text-marca-primario flex items-center justify-center font-bold text-lg border-2 border-dashed border-border shrink-0">
                  <Icon name="person" size="md" className="text-marca-primario/60" />
                </div>
              )}
            </div>

            <div className="flex-1 space-y-1.5 min-w-0">
              <span className="text-xs font-semibold text-text-primary block">
                Foto de Perfil
              </span>
              <p className="text-[11px] text-text-muted leading-tight">
                Se optimiza automáticamente para avatares (PNG, JPG, WEBP).
              </p>
              <div className="flex items-center gap-2 pt-0.5">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-app-surface border border-border hover:bg-app-surface-muted/80 text-text-primary transition-colors shadow-2xs">
                  <Icon name="upload" size="14px" className="text-marca-primario" />
                  <span>{fotoPreview && !eliminarFoto ? 'Cambiar imagen' : 'Subir imagen'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setFotoFile(file);
                        setFotoPreview(URL.createObjectURL(file));
                        setEliminarFoto(false);
                      }
                    }}
                  />
                </label>
                {(fotoPreview || user?.fotoUrl) && !eliminarFoto && (
                  <button
                    type="button"
                    onClick={() => {
                      setFotoFile(null);
                      setFotoPreview(null);
                      setEliminarFoto(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-danger hover:bg-danger/10 rounded-lg transition-colors"
                  >
                    <Icon name="delete" size="14px" />
                    <span>Quitar</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Full Name */}
          <div className="space-y-1.5">
            <Label htmlFor="nombre">Nombre Completo</Label>
            <Input
              id="nombre"
              name="user_fullname_field"
              type="text"
              required
              autoComplete="off"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </div>

          <section className="rounded-2xl border border-border bg-app-surface-muted/45 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary">
                <Icon name="cake" size="22px" />
              </span>
              <div className="min-w-0 flex-1">
                <Label htmlFor="fechaNacimientoDia" className="text-sm font-bold text-text-primary">Fecha de nacimiento</Label>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">Opcional. Se usará para mostrar el cumpleaños en Proyección.</p>
              </div>
              {fechaDeNacimiento && (
                <button
                  type="button"
                  onClick={() => setFechaNacimientoPartes({ dia: '', mes: '', anio: '' })}
                  className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-app-surface hover:text-danger"
                >
                  Limpiar
                </button>
              )}
            </div>

            <div className="mt-5 grid grid-cols-[0.8fr_1.35fr_1fr] gap-2.5 sm:gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fechaNacimientoDia" className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Día</Label>
                <Select
                  id="fechaNacimientoDia"
                  value={fechaNacimientoPartes.dia}
                  onChange={(e) => handleFechaNacimientoParte('dia', e.target.value)}
                  aria-label="Día de nacimiento"
                >
                  <option value="">Día</option>
                  {diasNacimiento.map((dia) => <option key={dia} value={dia}>{Number(dia)}</option>)}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fechaNacimientoMes" className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Mes</Label>
                <Select
                  id="fechaNacimientoMes"
                  value={fechaNacimientoPartes.mes}
                  onChange={(e) => handleFechaNacimientoParte('mes', e.target.value)}
                  aria-label="Mes de nacimiento"
                >
                  <option value="">Mes</option>
                  {MESES_NACIMIENTO.map((mes) => (
                    <option
                      key={mes.valor}
                      value={mes.valor}
                      disabled={fechaNacimientoPartes.anio === String(anioActual) && Number(mes.valor) > mesActual}
                    >
                      {mes.nombre}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fechaNacimientoAnio" className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Año</Label>
                <Select
                  id="fechaNacimientoAnio"
                  value={fechaNacimientoPartes.anio}
                  onChange={(e) => handleFechaNacimientoParte('anio', e.target.value)}
                  aria-label="Año de nacimiento"
                >
                  <option value="">Año</option>
                  {aniosNacimiento.map((anio) => <option key={anio} value={anio}>{anio}</option>)}
                </Select>
              </div>
            </div>

            {hayFechaNacimientoParcial ? (
              <p role="status" className="mt-3 text-xs font-medium text-warning-text">Completa los tres campos para guardar la fecha.</p>
            ) : fechaDeNacimiento ? (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-brand-primary/10 bg-app-surface px-3.5 py-3">
                <Icon name="event_available" size="18px" className="shrink-0 text-brand-primary" />
                <p className="text-sm font-semibold text-text-primary">
                  {new Date(`${fechaDeNacimiento}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
            ) : null}
          </section>

          {/* Password (Optional on edit, mandatory on create) */}
          <div className="space-y-1.5">
            <Label htmlFor="password">
              {isEditing ? 'Contraseña (dejar en blanco para conservar)' : 'Contraseña'}
            </Label>

            <div className="relative">
              <Input
                id="password"
                name="user_password_field"
                autoComplete="new-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEditing ? '••••••••' : 'Mínimo 6 caracteres'}
                className="pr-10 font-mono text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-text-muted hover:text-text-primary transition-colors"
                title={showPassword ? 'Ocultar' : 'Mostrar'}
              >
                <Icon name={showPassword ? 'visibility_off' : 'visibility'} size="xs" />
              </button>
            </div>
          </div>

          {/* Role & Department Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rol">Rol del Sistema</Label>
              <Select
                id="rol"
                value={rolId}
                onChange={(e) => handleRoleChange(Number(e.target.value))}
                required
              >
                {availableRoles.map((r) => {
                  let label = r.nombre;
                  if (r.codigo === 'ADMIN') label = 'Administrador';
                  else if (r.codigo === 'ALMACENISTA') label = 'Almacenistas';
                  else if (r.codigo === 'AUDITOR') label = 'Auditor';
                  else if (r.codigo === 'SUPER_ADMIN') label = 'Super Admin';
                  else if (r.codigo === 'VISUALIZADOR') label = 'Visualizador';

                  return (
                    <option key={r.id} value={r.id}>
                      {label}
                    </option>
                  );
                })}
              </Select>
            </div>

            {/* Departamento fijo en Pieles (no editable a Materia Prima) */}
            {isSuperAdminUser && (
              <div className="space-y-1.5">
                <Label htmlFor="departamento">Departamento</Label>
                <Select
                  id="departamento"
                  value={departamentoId || pielesDepto?.id || ''}
                  onChange={() => {}}
                  disabled
                  required
                >
                  {pielesDepto ? (
                    <option value={pielesDepto.id}>{pielesDepto.nombre}</option>
                  ) : (
                    departamentos
                      .filter((d) => d.codigo !== 'MATERIA_PRIMA')
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nombre}
                        </option>
                      ))
                  )}
                </Select>
              </div>
            )}
          </div>

          {/* Líneas Asignadas solo para ALMACENISTA */}
          {isAlmacenista && (
            <div className="space-y-2.5 p-3.5 bg-cuadra-arena/30 rounded-xl border border-border">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-text-primary uppercase tracking-wider">
                  Líneas de Producción (Listados)
                </Label>
                <span className="text-2xs text-text-muted">
                  {modoLineas === 'TODAS'
                    ? 'Acceso global (todas)'
                    : modoLineas === 'SIN_LINEAS'
                      ? 'Sin líneas (solo cumpleaños / consulta)'
                      : `${Object.keys(lineasConfigMap).length} seleccionada(s)`}
                </span>
              </div>

              {/* Selector de modo: Todas vs Específicas vs Sin líneas */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModoLineas('TODAS');
                    setLineasConfigMap({});
                  }}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-center ${
                    modoLineas === 'TODAS'
                      ? 'bg-marca-primario/10 border-marca-primario/30 text-marca-primario font-semibold'
                      : 'bg-app-surface border-border text-text-secondary hover:bg-app-surface-muted'
                  }`}
                >
                  Todas las líneas
                </button>
                <button
                  type="button"
                  onClick={() => setModoLineas('ESPECIFICAS')}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-center ${
                    modoLineas === 'ESPECIFICAS'
                      ? 'bg-marca-primario/10 border-marca-primario/30 text-marca-primario font-semibold'
                      : 'bg-app-surface border-border text-text-secondary hover:bg-app-surface-muted'
                  }`}
                >
                  Líneas específicas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModoLineas('SIN_LINEAS');
                    setLineasConfigMap({});
                  }}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-center ${
                    modoLineas === 'SIN_LINEAS'
                      ? 'bg-marca-primario/10 border-marca-primario/30 text-marca-primario font-semibold'
                      : 'bg-app-surface border-border text-text-secondary hover:bg-app-surface-muted'
                  }`}
                >
                  Sin líneas
                </button>
              </div>

              {modoLineas === 'TODAS' ? (
                <p className="text-2xs text-text-muted italic px-1">
                  Puede separar y entregar en todas las líneas de producción activas (sin tener línea fija en el tablero de proyección).
                </p>
              ) : modoLineas === 'SIN_LINEAS' ? (
                <p className="text-2xs text-text-muted italic px-1">
                  No tiene líneas asignadas; no podrá ver ni operar listados en almacén.
                </p>
              ) : availableLines.length > 0 ? (
                (() => {
                  const lineasBota = availableLines.filter((l) => l.area === 'BOTA');
                  const lineasAccesorios = availableLines.filter((l) => l.area !== 'BOTA');

                  return (
                    <div className="space-y-2 pt-1 border-t border-border/50">
                      {lineasBota.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between pb-1">
                            <span className="text-3xs font-semibold uppercase tracking-wider text-text-secondary">
                              Área Bota
                            </span>
                            <span className="text-3xs text-text-muted">
                              {lineasBota.filter((l) => Boolean(lineasConfigMap[l.id])).length} / {lineasBota.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {lineasBota.map((linea) => {
                              const tipo = lineasConfigMap[linea.id];
                              return (
                                <button
                                  key={linea.id}
                                  type="button"
                                  onClick={() => handleToggleLinea(linea.id)}
                                  title={
                                    tipo === 'TITULAR'
                                      ? 'Línea propia (se proyecta en su tablero)'
                                      : tipo === 'APOYO'
                                        ? 'Permiso operativo en línea'
                                        : 'Clic para asignar'
                                  }
                                  className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                    tipo === 'TITULAR'
                                      ? 'bg-marca-primario/15 border border-marca-primario/40 text-marca-primario font-semibold'
                                      : tipo === 'APOYO'
                                        ? 'bg-marca-primario/10 border border-marca-primario/25 text-text-primary font-medium'
                                        : 'bg-app-surface border border-border text-text-secondary hover:bg-app-surface-muted'
                                  }`}
                                >
                                  {tipo === 'TITULAR' && <span>★</span>}
                                  {tipo === 'APOYO' && <span>✓</span>}
                                  <span>{linea.nombre}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {lineasAccesorios.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between pb-1 pt-1">
                            <span className="text-3xs font-semibold uppercase tracking-wider text-text-secondary">
                              Área Accesorios
                            </span>
                            <span className="text-3xs text-text-muted">
                              {lineasAccesorios.filter((l) => Boolean(lineasConfigMap[l.id])).length} / {lineasAccesorios.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {lineasAccesorios.map((linea) => {
                              const tipo = lineasConfigMap[linea.id];
                              return (
                                <button
                                  key={linea.id}
                                  type="button"
                                  onClick={() => handleToggleLinea(linea.id)}
                                  title={
                                    tipo === 'TITULAR'
                                      ? 'Línea propia (se proyecta en su tablero)'
                                      : tipo === 'APOYO'
                                        ? 'Permiso operativo en línea'
                                        : 'Clic para asignar'
                                  }
                                  className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                    tipo === 'TITULAR'
                                      ? 'bg-marca-primario/15 border border-marca-primario/40 text-marca-primario font-semibold'
                                      : tipo === 'APOYO'
                                        ? 'bg-marca-primario/10 border border-marca-primario/25 text-text-primary font-medium'
                                        : 'bg-app-surface border border-border text-text-secondary hover:bg-app-surface-muted'
                                  }`}
                                >
                                  {tipo === 'TITULAR' && <span>★</span>}
                                  {tipo === 'APOYO' && <span>✓</span>}
                                  <span>{linea.nombre}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <p className="text-xs text-text-muted italic">
                  No hay líneas de producción configuradas en este departamento.
                </p>
              )}
            </div>
          )}

          {/* Permisos Efectivos por Usuario (Exclusivo para SUPER_ADMIN) */}
          {isSuperAdminUser && permisos.length > 0 && selectedRole?.codigo !== 'SUPER_ADMIN' && (
            <div className="rounded-xl border border-border bg-app-surface overflow-hidden">
              <button
                type="button"
                onClick={() => setShowExcepciones((prev) => !prev)}
                className="w-full px-3.5 py-2.5 bg-cuadra-arena/25 hover:bg-cuadra-arena/40 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Icon name="tune" size="xs" className="text-brand-primary" />
                  <span className="text-xs font-bold uppercase tracking-wider text-text-primary">
                    Permisos
                  </span>
                  {excepcionesCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-2xs font-mono font-bold bg-brand-primary text-white leading-none">
                      {excepcionesCount}
                    </span>
                  )}
                </div>
                <Icon
                  name={showExcepciones ? 'expand_less' : 'expand_more'}
                  size="sm"
                  className="text-text-muted"
                />
              </button>

              {showExcepciones && (
                <div className="p-3.5 space-y-4 border-t border-border/60 bg-app-surface/50">
                  <p className="text-[11px] text-text-muted">
                    Haz clic en una capacidad para otorgar un permiso adicional al rol (<span className="text-emerald-700 font-bold">+ Concedido</span>) o revocar uno heredado (<span className="text-danger font-bold line-through">− Denegado</span>).
                  </p>

                  <div className="space-y-4 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                    {CATEGORIAS_ORDEN.filter((cat) => permisosPorCategoria[cat]?.length).map((cat) => {
                      const items = permisosPorCategoria[cat] || [];
                      return (
                        <div key={cat} className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wider text-text-secondary pb-1 border-b border-border/50">
                            <Icon
                              name={
                                cat.includes('Vales')
                                  ? 'receipt_long'
                                  : cat.includes('Listados')
                                  ? 'assignment'
                                  : cat.includes('Usuarios')
                                  ? 'group'
                                  : 'settings'
                              }
                              size="13px"
                              className="text-brand-primary"
                            />
                            <span>{cat}</span>
                            <span className="text-3xs text-text-muted ml-auto font-mono">
                              {items.filter((p) => {
                                const isBase = permisosBaseRol.has(p.codigo);
                                const exc = excepcionesMap[p.id];
                                return (isBase && exc !== 'DENEGAR') || exc === 'CONCEDER';
                              }).length} / {items.length} activos
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {items.map((permiso) => {
                              const info = PERMISOS_INFO[permiso.codigo];
                              const nombreAmigable = info?.nombre || permiso.nombre || permiso.codigo;
                              const descripcionAmigable = info?.descripcion || permiso.descripcion;
                              const isBase = permisosBaseRol.has(permiso.codigo);
                              const exc = excepcionesMap[permiso.id];
                              const isEffective = (isBase && exc !== 'DENEGAR') || exc === 'CONCEDER';

                              return (
                                <button
                                  key={permiso.id}
                                  type="button"
                                  onClick={() => handleCyclePermisoExcepcion(permiso, isBase)}
                                  className={`flex flex-col text-left p-2.5 rounded-xl border transition-all cursor-pointer select-none space-y-1 ${
                                    exc === 'CONCEDER'
                                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-950 dark:text-emerald-100 shadow-2xs ring-1 ring-emerald-500/30'
                                      : exc === 'DENEGAR'
                                      ? 'bg-danger/10 border-danger/30 text-danger opacity-80 line-through'
                                      : isEffective
                                      ? 'bg-app-surface border-border/80 text-text-primary hover:border-brand-primary/50'
                                      : 'bg-app-surface/50 border-border/40 text-text-muted hover:border-border hover:text-text-secondary'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-1.5 w-full">
                                    <span className="text-xs font-bold text-text-primary leading-tight">
                                      {nombreAmigable}
                                    </span>
                                    <span
                                      className={`text-[10px] uppercase font-extrabold px-1.5 py-0.5 rounded-full shrink-0 tracking-wide ${
                                        exc === 'CONCEDER'
                                          ? 'bg-emerald-600 text-white'
                                          : exc === 'DENEGAR'
                                          ? 'bg-danger text-white'
                                          : isBase
                                          ? 'bg-brand-primary/15 text-brand-primary'
                                          : 'bg-cuadra-arena text-text-muted border border-border/70'
                                      }`}
                                    >
                                      {exc === 'CONCEDER'
                                        ? '+ Concedido'
                                        : exc === 'DENEGAR'
                                        ? '− Denegado'
                                        : isBase
                                        ? 'Rol base'
                                        : 'Inactivo'}
                                    </span>
                                  </div>

                                  <p className="text-[11px] text-text-secondary leading-snug line-clamp-2">
                                    {descripcionAmigable}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && <p className="text-xs text-danger font-medium">{error}</p>}
        </ModalBody>

        {/* Form Actions */}
        <ModalFooter className="flex items-center justify-end gap-3">
          <Button type="button" variant="cancelar" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" variant="guardar" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Spinner size="18px" className="mr-2" />
                Guardando...
              </>
            ) : isEditing ? (
              'Actualizar Usuario'
            ) : (
              'Crear Usuario'
            )}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
