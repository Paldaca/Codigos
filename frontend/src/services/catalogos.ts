import type { RegistroHistorial } from '@cereipo/ui'
import type {
  CatalogosAgrupados,
  ConfiguracionOrg,
  InstantaneaCatalogoItem,
  ProyectoShellExcluido,
  Segmento,
  TipoSegmento,
} from '../types/catalogos'
import { pedir } from './http'

export type HistorialSegmentoItem = RegistroHistorial & {
  reversible: boolean
  instantanea_id: number | null
}

export const catalogosApi = {
  obtenerConfigOrg: () => pedir<ConfiguracionOrg>('GET', '/api/catalogos/organizacion/'),
  guardarConfigOrg: (datos: {
    sigla: string
    correo_notificacion: string
    notificar_por_correo: boolean
    motivo?: string
  }) => pedir<ConfiguracionOrg>('PUT', '/api/catalogos/organizacion/', datos),
  listarSegmentos: (incluirInactivos = false, signal?: AbortSignal) =>
    pedir<{ segmentos: CatalogosAgrupados }>(
      'GET',
      `/api/catalogos/segmentos/${incluirInactivos ? '?incluir_inactivos=1' : ''}`,
      undefined,
      { signal },
    ),
  crearSegmento: (datos: {
    tipo: TipoSegmento
    proyecto_codigo?: string
    codigo: string
    nombre: string
    codigo_shell?: string
    orden?: number
    activo?: boolean
    motivo?: string
  }) => pedir<Segmento>('POST', '/api/catalogos/segmentos/', datos),
  actualizarSegmento: (
    id: number,
    datos: Partial<Pick<Segmento, 'nombre' | 'codigo_shell' | 'orden' | 'activo'>> & { motivo?: string },
  ) => pedir<Segmento>('PATCH', `/api/catalogos/segmentos/${id}/`, datos),
  eliminarSegmento: (id: number, motivo = '') =>
    pedir<{ eliminado: boolean; id: number; tipo: TipoSegmento; codigo: string; nombre: string }>(
      'DELETE',
      `/api/catalogos/segmentos/${id}/`,
      motivo ? { motivo } : undefined,
    ),
  reasignarNumeroProyecto: (id: number, nuevo_codigo: string, motivo = '') =>
    pedir<Segmento>('POST', `/api/catalogos/segmentos/${id}/reasignar/`, { nuevo_codigo, motivo }),
  asignarProyectoShell: (datos: {
    asignar_todos?: boolean
    codigo_shell?: string
    nombre?: string
    numero_proyecto?: string
    proyectos?: Array<{ codigo: string; nombre: string }>
    motivo?: string
  }) =>
    pedir<{ segmento?: Segmento; asignados?: Segmento[]; total?: number }>(
      'POST',
      '/api/catalogos/proyectos-shell/asignar/',
      datos,
    ),
  listarProyectosShellExcluidos: (signal?: AbortSignal) =>
    pedir<{ resultados: ProyectoShellExcluido[] }>(
      'GET',
      '/api/catalogos/proyectos-shell/excluidos/',
      undefined,
      { signal },
    ),
  excluirProyectoShell: (datos: {
    codigo_shell: string
    nombre_shell?: string
    excluir?: boolean
    motivo?: string
  }) => pedir<{ codigo_shell: string; excluido: boolean }>('POST', '/api/catalogos/proyectos-shell/excluir/', datos),
  sembrarEstandar: () => pedir<{ creados: number; total: number }>('POST', '/api/catalogos/sembrar-estandar/', {}),
  restablecerPlantilla: (datos: {
    tipo?: TipoSegmento | ''
    desactivar_personalizados?: boolean
    motivo?: string
  }) =>
    pedir<{
      creados: number
      restaurados: number
      desactivados: number
      total: number
      instantanea_id: number
    }>('POST', '/api/catalogos/restablecer-plantilla/', datos),
  loteSegmentos: (datos: {
    tipo: TipoSegmento
    accion: 'activar_todos' | 'desactivar_todos' | 'solo_general'
    motivo?: string
  }) => pedir<{ actualizados: number; instantanea_id: number }>('POST', '/api/catalogos/segmentos/lote/', datos),
  listarHistorial: (tipo: TipoSegmento | '' = '', signal?: AbortSignal) =>
    pedir<{ resultados: HistorialSegmentoItem[] }>(
      'GET',
      `/api/catalogos/segmentos/historial/${tipo ? `?tipo=${encodeURIComponent(tipo)}` : ''}`,
      undefined,
      { signal },
    ),
  revertirCambio: (historialId: string | number) =>
    pedir<{ segmento: Segmento; revertido_de: number }>(
      'POST',
      `/api/catalogos/segmentos/revertir/${encodeURIComponent(String(historialId))}/`,
      {},
    ),
  listarInstantaneas: (signal?: AbortSignal) =>
    pedir<{ resultados: InstantaneaCatalogoItem[] }>('GET', '/api/catalogos/instantaneas/', undefined, { signal }),
  restaurarInstantanea: (instantaneaId: number) =>
    pedir<{ restaurados: number; respaldo_id: number }>(
      'POST',
      `/api/catalogos/instantaneas/${instantaneaId}/restaurar/`,
      {},
    ),
}
