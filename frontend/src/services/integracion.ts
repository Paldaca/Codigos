import type { IdentidadYo, SaludEstado } from '../types/identidad'
import { pedir } from './http'

export interface MaestroShellItem {
  entidad: 'shell.clientes' | 'shell.proyectos' | 'shell.disciplinas'
  clave: string
  datos: { codigo?: string; nombre?: string; cliente_codigo?: string | null; estado?: string }
}

export const integracionApi = {
  salud: () => pedir<SaludEstado>('GET', '/salud/'),
  yo: () => pedir<IdentidadYo>('GET', '/api/yo/'),
  ambitos: () => pedir<{ ambitos: Array<{ proyecto: string; codigo: string; nombre: string; activo: boolean }> }>('GET', '/api/administracion/ambitos/'),
  maestrosShell: (entidad?: string, signal?: AbortSignal) =>
    pedir<{ resultados: MaestroShellItem[] }>(
      'GET',
      entidad ? `/api/integracion/maestros-shell/?entidad=${encodeURIComponent(entidad)}` : '/api/integracion/maestros-shell/',
      undefined,
      { signal },
    ),
  sincronizarMaestrosShell: () =>
    pedir<{ sincronizado: boolean; resumen: Record<string, number>; resultados: MaestroShellItem[] }>(
      'POST',
      '/api/integracion/maestros-shell/sincronizar/',
      {},
    ),
}
