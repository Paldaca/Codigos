import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  ExternalLink,
  History,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  X,
} from 'lucide-react'
import { obtenerOrigenShell } from '@cereipo/embed'
import { ConfiguracionSiglaCard } from '../../components/ConfiguracionSiglaCard'
import { HistorialCatalogoModal } from '../../components/HistorialCatalogoModal'
import { esValorGeneral } from '../../components/motorCodigosInfo'
import { useAvisos } from '../../context/AvisosContext'
import { useIdentidad } from '../../context/IdentidadContext'
import { CATALOGO_ORIGINAL } from '../../data/catalogoOriginal'
import { catalogosApi, type HistorialSegmentoItem } from '../../services/catalogos'
import { integracionApi, type MaestroShellItem } from '../../services/integracion'
import type {
  CatalogosAgrupados,
  ProyectoShellExcluido,
  Segmento,
  TipoSegmento,
} from '../../types/catalogos'
import { Aviso, Boton, Casilla, Dialogo } from '../../ui/componentes'

type TabConfig = 'catalogos' | 'sigla' | 'acceso'

const TIPOS_INFO: Record<TipoSegmento, { titulo: string; sigla: string; ejCod: string; ejNom: string }> = {
  proyecto: { titulo: 'Proyectos', sigla: 'NN', ejCod: '15', ejNom: 'Ampliación Planta Sur' },
  subproyecto: { titulo: 'Subproyectos', sigla: 'S', ejCod: 'B', ejNom: 'Fase B' },
  departamento: { titulo: 'Departamentos', sigla: 'DEPT', ejCod: 'OP', ejNom: 'Operaciones' },
  disciplina: { titulo: 'Disciplinas', sigla: 'DISC', ejCod: 'S', ejNom: 'Seguridad' },
  tipo_documento: { titulo: 'Tipos', sigla: 'TIPO', ejCod: 'MEM', ejNom: 'Memoria de Cálculo' },
}

const TIPOS_ORDEN: TipoSegmento[] = ['proyecto', 'subproyecto', 'departamento', 'disciplina', 'tipo_documento']
const POR_PAGINA = 25

export function ConfiguracionPage({
  ruta = '',
  tabInicial = 'catalogos',
  alAbrirAyuda,
}: {
  ruta?: string
  tabInicial?: TabConfig
  alAbrirAyuda?: () => void
}) {
  const { identidad, puede } = useIdentidad()
  const { notificar } = useAvisos()

  const esAdminOrg = identidad.tipo === 'listo' && identidad.yo.es_admin_organizacion
  const puedeCatalogos = puede('codigos:catalogos:administrar') || esAdminOrg
  const puedeAcceso = esAdminOrg || puede('codigos:administracion:gestionar')

  const proyectoUrl = useMemo(() => {
    const query = ruta.includes('?') ? ruta.split('?')[1] : window.location.search.slice(1)
    return new URLSearchParams(query).get('proyecto')?.trim().toUpperCase() ?? ''
  }, [ruta])

  const [tab, setTab] = useState<TabConfig>(() => {
    if (proyectoUrl && puedeCatalogos) return 'catalogos'
    if (tabInicial === 'acceso' && puedeAcceso) return 'acceso'
    if (puedeCatalogos) return 'catalogos'
    return 'acceso'
  })

  // Catálogos state
  const [catalogos, setCatalogos] = useState<CatalogosAgrupados | null>(null)
  const [maestrosShell, setMaestrosShell] = useState<MaestroShellItem[]>([])
  const [proyectosExcluidos, setProyectosExcluidos] = useState<ProyectoShellExcluido[]>([])
  const [historialReciente, setHistorialReciente] = useState<HistorialSegmentoItem[]>([])
  const [tipoActivo, setTipoActivo] = useState<TipoSegmento>('proyecto')
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activos' | 'inactivos' | 'personalizados'>('todos')
  const [filtroProyectoPadre, setFiltroProyectoPadre] = useState<string>('__todos__')
  const [pagina, setPagina] = useState(1)
  const [mostrarFormNuevo, setMostrarFormNuevo] = useState(false)
  const [menuMasAbierto, setMenuMasAbierto] = useState(false)
  const [nuevoCodigo, setNuevoCodigo] = useState('')
  const [nuevoNombre, setNuevoNombre] = useState('')
  const [nuevoShell, setNuevoShell] = useState('')
  const [nuevoProyectoPadre, setNuevoProyectoPadre] = useState('')
  const [seleccionNNPorShell, setSeleccionNNPorShell] = useState<Record<string, string>>({})
  const [mostrarExcluidos, setMostrarExcluidos] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [editCodigo, setEditCodigo] = useState('')
  const [editNombre, setEditNombre] = useState('')
  const [editShell, setEditShell] = useState('')
  const [editOrden, setEditOrden] = useState(0)
  const [modalReset, setModalReset] = useState<{ alcance: 'tipo' | 'todo' } | null>(null)
  const [desactivarPersonalizados, setDesactivarPersonalizados] = useState(true)
  const [modalHistorial, setModalHistorial] = useState(false)

  useEffect(() => {
    if (proyectoUrl && puedeCatalogos) {
      setTab('catalogos')
      setTipoActivo('proyecto')
    }
  }, [proyectoUrl, puedeCatalogos])

  // Acceso state
  const [ambitos, setAmbitos] = useState<Array<{ proyecto: string; codigo: string; nombre: string; activo: boolean }>>([])

  const [cargando, setCargando] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  const cargarCatalogos = useCallback(
    (signal?: AbortSignal) => {
      if (!puedeCatalogos) {
        setCargando(false)
        return
      }
      setCargando(true)
      Promise.all([
        catalogosApi.listarSegmentos(true, signal),
        catalogosApi.listarHistorial('', signal).catch(() => ({ resultados: [] })),
        integracionApi.maestrosShell(undefined, signal).catch(() => ({ resultados: [] })),
        catalogosApi.listarProyectosShellExcluidos(signal).catch(() => ({ resultados: [] })),
      ])
        .then(([segRes, histRes, shellRes, exclRes]) => {
          setCatalogos(segRes.segmentos)
          setHistorialReciente(histRes.resultados)
          setMaestrosShell(shellRes.resultados)
          setProyectosExcluidos(exclRes.resultados)
        })
        .catch((e: unknown) => {
          if (e instanceof Error && e.name === 'AbortError') return
          setError(e instanceof Error ? e.message : String(e))
        })
        .finally(() => {
          if (!signal?.aborted) setCargando(false)
        })
    },
    [puedeCatalogos],
  )

  useEffect(() => {
    const ctrl = new AbortController()
    cargarCatalogos(ctrl.signal)
    return () => ctrl.abort()
  }, [cargarCatalogos])

  useEffect(() => {
    if (!puedeAcceso) return
    const ctrl = new AbortController()
    integracionApi
      .ambitos()
      .then((r) => {
        if (!ctrl.signal.aborted) setAmbitos(r.ambitos)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [puedeAcceso])

  const mapaOriginal = useMemo(() => {
    const map = new Map<string, Segmento>()
    for (const t of TIPOS_ORDEN) {
      for (const s of CATALOGO_ORIGINAL[t]) {
        map.set(`${t}:${s.codigo}`, s)
      }
    }
    return map
  }, [])

  const estadoRespectoOriginal = useCallback(
    (seg: Segmento): 'estandar' | 'editado' | 'propio' => {
      const orig = mapaOriginal.get(`${seg.tipo}:${seg.codigo}`)
      if (!orig) return 'propio'
      if (orig.nombre !== seg.nombre || !seg.activo) return 'editado'
      return 'estandar'
    },
    [mapaOriginal],
  )

  const segmentosFiltrados = useMemo(() => {
    const lista = catalogos?.[tipoActivo] ?? []
    const q = busqueda.trim().toLowerCase()
    return lista.filter((s) => {
      if (filtroEstado === 'activos' && !s.activo) return false
      if (filtroEstado === 'inactivos' && s.activo) return false
      if (filtroEstado === 'personalizados' && estadoRespectoOriginal(s) === 'estandar') return false
      if (tipoActivo === 'subproyecto' && filtroProyectoPadre !== '__todos__') {
        if ((s.proyecto_codigo || '') !== filtroProyectoPadre) return false
      }
      if (!q) return true
      return (
        s.codigo.toLowerCase().includes(q) ||
        s.nombre.toLowerCase().includes(q) ||
        s.codigo_shell.toLowerCase().includes(q) ||
        (s.proyecto_codigo || '').toLowerCase().includes(q)
      )
    })
  }, [catalogos, tipoActivo, busqueda, filtroEstado, filtroProyectoPadre, estadoRespectoOriginal])

  const proyectosParaSubproyectos = useMemo(
    () => (catalogos?.proyecto ?? []).filter((p) => p.activo && p.codigo !== '00'),
    [catalogos],
  )

  const mapaNombreProyectoPadre = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of catalogos?.proyecto ?? []) m.set(p.codigo, p.nombre)
    return m
  }, [catalogos])

  const totalPaginas = Math.max(1, Math.ceil(segmentosFiltrados.length / POR_PAGINA))
  const paginaSegura = Math.min(pagina, totalPaginas)
  const visibles = segmentosFiltrados.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA)

  const ultimoReversible = useMemo(() => historialReciente.find((h) => h.reversible) ?? null, [historialReciente])
  const totalCatalogo = useMemo(
    () => (catalogos ? TIPOS_ORDEN.reduce((acc, t) => acc + catalogos[t].length, 0) : 0),
    [catalogos],
  )

  const soportaVinculoShell = tipoActivo === 'proyecto' || tipoActivo === 'disciplina'

  const opcionesShell = useMemo(() => {
    const entidad = tipoActivo === 'proyecto' ? 'shell.proyectos' : tipoActivo === 'disciplina' ? 'shell.disciplinas' : null
    if (!entidad) return []
    return maestrosShell
      .filter((m) => m.entidad === entidad)
      .map((m) => ({
        codigo: (m.datos.codigo || m.clave || '').toUpperCase(),
        nombre: m.datos.nombre || m.datos.codigo || m.clave,
      }))
      .filter((o) => o.codigo)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [maestrosShell, tipoActivo])

  const mapaNombreShell = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of opcionesShell) m.set(o.codigo.toUpperCase(), o.nombre)
    return m
  }, [opcionesShell])

  const proyectosShellDisponibles = useMemo(
    () =>
      maestrosShell
        .filter((m) => m.entidad === 'shell.proyectos')
        .map((m) => ({
          codigo: (m.datos.codigo || m.clave || '').toUpperCase(),
          nombre: m.datos.nombre || m.datos.codigo || m.clave,
        }))
        .filter((o) => o.codigo)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [maestrosShell],
  )

  const pendientesShell = useMemo(() => {
    const vinculados = new Set(
      (catalogos?.proyecto ?? [])
        .filter((p) => p.activo && p.codigo_shell)
        .map((p) => p.codigo_shell.toUpperCase()),
    )
    const excluidos = new Set(proyectosExcluidos.map((e) => e.codigo_shell.toUpperCase()))
    return proyectosShellDisponibles.filter((p) => !vinculados.has(p.codigo) && !excluidos.has(p.codigo))
  }, [proyectosShellDisponibles, catalogos, proyectosExcluidos])

  const numerosProyectoLibres = useMemo(() => {
    const usados = new Set((catalogos?.proyecto ?? []).map((p) => p.codigo))
    const libres: string[] = []
    for (let i = 1; i <= 99; i++) {
      const cod = String(i).padStart(2, '0')
      if (!usados.has(cod)) libres.push(cod)
    }
    return libres
  }, [catalogos])

  async function sincronizarDelShell() {
    setError('')
    setSincronizando(true)
    try {
      const res = await integracionApi.sincronizarMaestrosShell()
      setMaestrosShell(res.resultados)
      if (res.sincronizado) {
        notificar('Catálogos del Shell sincronizados', 'Proyectos y disciplinas actualizados.', 'ok')
      } else {
        notificar('No se pudo contactar al Shell', 'Se muestran los datos locales guardados.', 'warn')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSincronizando(false)
    }
  }

  async function asignarProyectoPendiente(p: { codigo: string; nombre: string }) {
    setError('')
    setEnviando(true)
    try {
      const elegido = seleccionNNPorShell[p.codigo] || ''
      const res = await catalogosApi.asignarProyectoShell({
        codigo_shell: p.codigo,
        nombre: p.nombre,
        numero_proyecto: elegido,
      })
      const seg = res.segmento
      notificar('Proyecto asignado', seg ? `${seg.codigo} · ${seg.nombre}` : p.nombre, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function asignarTodosPendientes() {
    if (pendientesShell.length === 0) return
    setError('')
    setEnviando(true)
    try {
      const res = await catalogosApi.asignarProyectoShell({
        asignar_todos: true,
        proyectos: pendientesShell,
      })
      notificar('Proyectos asignados', `${res.total ?? 0} proyecto(s) vinculados automáticamente.`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function alternarExclusionShell(codigoShell: string, nombreShell: string, excluir: boolean) {
    setError('')
    setEnviando(true)
    try {
      await catalogosApi.excluirProyectoShell({
        codigo_shell: codigoShell,
        nombre_shell: nombreShell,
        excluir,
      })
      notificar(
        excluir ? 'Proyecto marcado sin codificación' : 'Proyecto habilitado para codificación',
        `${codigoShell} · ${nombreShell}`,
        'ok',
      )
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function sembrarPlantilla() {
    setError('')
    setEnviando(true)
    try {
      const r = await catalogosApi.sembrarEstandar()
      cargarCatalogos()
      notificar('Plantilla original cargada', `${r.creados} elementos agregados.`, 'ok')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function agregarSegmento(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      await catalogosApi.crearSegmento({
        tipo: tipoActivo,
        proyecto_codigo: tipoActivo === 'subproyecto' ? nuevoProyectoPadre : '',
        codigo: nuevoCodigo,
        nombre: nuevoNombre,
        codigo_shell: nuevoShell,
      })
      notificar('Elemento agregado', `${nuevoCodigo} · ${nuevoNombre}`, 'ok')
      setNuevoCodigo('')
      setNuevoNombre('')
      setNuevoShell('')
      setMostrarFormNuevo(false)
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function guardarEdicion(seg: Segmento) {
    if (!editNombre.trim()) return
    setError('')
    setEnviando(true)
    try {
      let codigoActual = seg.codigo
      const nuevoNum = editCodigo.trim().toUpperCase()
      if (
        seg.tipo === 'proyecto' &&
        seg.codigo !== '00' &&
        !seg.bloqueado_por_codigos &&
        nuevoNum &&
        nuevoNum !== seg.codigo
      ) {
        const reasignado = await catalogosApi.reasignarNumeroProyecto(seg.id, nuevoNum)
        codigoActual = reasignado.codigo
      }
      await catalogosApi.actualizarSegmento(seg.id, {
        nombre: editNombre.trim(),
        codigo_shell: editShell.trim().toUpperCase(),
        orden: editOrden,
      })
      setEditandoId(null)
      notificar('Segmento actualizado', `${codigoActual} · ${editNombre.trim()}`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function alternarActivo(seg: Segmento) {
    setError('')
    setEnviando(true)
    try {
      await catalogosApi.actualizarSegmento(seg.id, { activo: !seg.activo })
      notificar(
        seg.activo ? 'Elemento desactivado' : 'Elemento reactivado',
        `${seg.codigo} · ${seg.nombre}`,
        'ok',
      )
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function ejecutarLote(accion: 'activar_todos' | 'solo_general') {
    setError('')
    setEnviando(true)
    try {
      const r = await catalogosApi.loteSegmentos({ tipo: tipoActivo, accion })
      notificar('Cambio aplicado', `${r.actualizados} elemento(s) actualizados (reversible).`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarReset() {
    if (!modalReset) return
    setError('')
    setEnviando(true)
    try {
      const r = await catalogosApi.restablecerPlantilla({
        tipo: modalReset.alcance === 'tipo' ? tipoActivo : '',
        desactivar_personalizados: desactivarPersonalizados,
      })
      setModalReset(null)
      notificar('Plantilla restablecida', `${r.restaurados} restaurados, ${r.desactivados} desactivados.`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function deshacerUltimo() {
    if (!ultimoReversible) return
    setError('')
    setEnviando(true)
    try {
      if (ultimoReversible.instantanea_id) {
        await catalogosApi.restaurarInstantanea(ultimoReversible.instantanea_id)
      } else {
        await catalogosApi.revertirCambio(ultimoReversible.id)
      }
      notificar('Cambio revertido', 'El catálogo volvió a su estado anterior.', 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  if (!puedeCatalogos && !puedeAcceso) {
    return (
      <section className="pagina-clean">
        <Aviso tono="warn">
          No tienes permisos para administrar los catálogos ni la configuración de Códigos (requiere el permiso{' '}
          <code>codigos:catalogos:administrar</code> o ser administrador de la organización en el Shell).
        </Aviso>
      </section>
    )
  }

  const infoActual = TIPOS_INFO[tipoActivo]
  const origenShell = obtenerOrigenShell()
  const mostrarColProyectoPadre = tipoActivo === 'subproyecto'
  const colSpanTabla = 4 + (soportaVinculoShell ? 1 : 0) + (mostrarColProyectoPadre ? 1 : 0)

  return (
    <section className="pagina-clean">
      <header className="cabecera-clean">
        <div>
          <h1>Configuración del módulo</h1>
          <p className="tenue">Administra el esquema de catálogos, la sigla inicial y el acceso de tu organización.</p>
        </div>

        <div className="tabs" role="tablist">
          {puedeCatalogos && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'catalogos'}
                className="tab"
                onClick={() => setTab('catalogos')}
              >
                Catálogos del esquema
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'sigla'}
                className="tab"
                onClick={() => setTab('sigla')}
              >
                Sigla y correo
              </button>
            </>
          )}
          {puedeAcceso && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'acceso'}
              className="tab"
              onClick={() => setTab('acceso')}
            >
              Acceso y Shell
            </button>
          )}
        </div>
      </header>

      {error && <Aviso tono="error">{error}</Aviso>}

      {/* Tab 1: Catálogos del esquema */}
      {tab === 'catalogos' && puedeCatalogos && (
        <div className="surface-clean">
          <div className="config-cat-top">
            <div className="nav-subtabs" role="tablist">
              {TIPOS_ORDEN.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tipoActivo === t}
                  className={`chip ${tipoActivo === t ? 'is-on' : ''}`}
                  onClick={() => {
                    setTipoActivo(t)
                    setPagina(1)
                    setEditandoId(null)
                    setBusqueda('')
                    setMenuMasAbierto(false)
                  }}
                >
                  {TIPOS_INFO[t].titulo}
                  <span className="chip-cuenta">
                    {(catalogos?.[t] ?? []).filter((s) => s.activo).length}
                  </span>
                </button>
              ))}
            </div>

            <div className="fila-botones" style={{ position: 'relative' }}>
              {tipoActivo === 'proyecto' && (
                <Boton
                  variante="secondary"
                  tamano="sm"
                  cargando={sincronizando}
                  disabled={sincronizando || enviando}
                  onClick={sincronizarDelShell}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Sincronizar del Shell
                </Boton>
              )}
              {totalCatalogo === 0 && (
                <Boton variante="secondary" tamano="sm" cargando={enviando} onClick={sembrarPlantilla}>
                  <Database size={15} aria-hidden="true" />
                  Cargar plantilla original
                </Boton>
              )}
              <Boton
                variante="primary"
                tamano="sm"
                onClick={() => {
                  if (tipoActivo === 'subproyecto' && filtroProyectoPadre !== '__todos__') {
                    setNuevoProyectoPadre(filtroProyectoPadre)
                  }
                  setMostrarFormNuevo((v) => !v)
                }}
              >
                <Plus size={15} aria-hidden="true" />
                Nuevo
              </Boton>
              <Boton
                variante="ghost"
                tamano="sm"
                aria-label="Más opciones"
                aria-expanded={menuMasAbierto}
                onClick={() => setMenuMasAbierto((v) => !v)}
              >
                <MoreHorizontal size={16} aria-hidden="true" />
              </Boton>
              {menuMasAbierto && (
                <div className="config-menu-mas" role="menu">
                  {ultimoReversible && (
                    <button
                      type="button"
                      className="config-menu-item"
                      disabled={enviando}
                      onClick={() => {
                        setMenuMasAbierto(false)
                        void deshacerUltimo()
                      }}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      Deshacer último cambio
                    </button>
                  )}
                  <button
                    type="button"
                    className="config-menu-item"
                    onClick={() => {
                      setMenuMasAbierto(false)
                      setModalHistorial(true)
                    }}
                  >
                    <History size={14} aria-hidden="true" />
                    Ver historial de cambios
                  </button>
                  {totalCatalogo > 0 && (
                    <>
                      {(tipoActivo === 'proyecto' || tipoActivo === 'subproyecto') && (
                        <button
                          type="button"
                          className="config-menu-item"
                          disabled={enviando}
                          onClick={() => {
                            setMenuMasAbierto(false)
                            void ejecutarLote('solo_general')
                          }}
                        >
                          <Building2 size={14} aria-hidden="true" />
                          Dejar solo general ({tipoActivo === 'proyecto' ? '00' : '0'})
                        </button>
                      )}
                      <button
                        type="button"
                        className="config-menu-item"
                        disabled={enviando}
                        onClick={() => {
                          setMenuMasAbierto(false)
                          void ejecutarLote('activar_todos')
                        }}
                      >
                        <Check size={14} aria-hidden="true" />
                        Activar todos en esta pestaña
                      </button>
                      <button
                        type="button"
                        className="config-menu-item"
                        disabled={enviando}
                        onClick={() => {
                          setMenuMasAbierto(false)
                          setModalReset({ alcance: 'todo' })
                        }}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        Restaurar plantilla original
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {tipoActivo === 'proyecto' && pendientesShell.length > 0 && (
            <div
              style={{
                padding: '14px 18px',
                borderTop: '1px solid var(--line)',
                background: 'var(--bg-soft, #f8fafc)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: 13.5 }}>
                    Proyectos del Shell sin asignar ({pendientesShell.length})
                  </strong>
                  <p className="tenue" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                    Asígnales un número automático (NN), elige uno libre o márcalos como sin codificación.
                  </p>
                </div>
                <Boton variante="primary" tamano="sm" disabled={enviando} onClick={asignarTodosPendientes}>
                  <Check size={14} aria-hidden="true" />
                  Asignar todos automáticamente
                </Boton>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                {pendientesShell.map((p) => {
                  const esDestacado = proyectoUrl === p.codigo
                  const nnElegido = seleccionNNPorShell[p.codigo] ?? ''
                  return (
                    <div
                      key={p.codigo}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-md, 8px)',
                        border: esDestacado ? '1.5px solid var(--primary, #5b21b6)' : '1px solid var(--line)',
                        background: '#fff',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="codigo-texto">{p.codigo}</span>
                        <span style={{ fontWeight: 500 }}>{p.nombre}</span>
                        {esDestacado && <span className="sub-etiqueta">Solicitado</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <select
                          aria-label={`Número para ${p.nombre}`}
                          value={nnElegido}
                          onChange={(e) =>
                            setSeleccionNNPorShell((prev) => ({ ...prev, [p.codigo]: e.target.value }))
                          }
                        >
                          <option value="">
                            Automático ({numerosProyectoLibres[0] ?? 'sin libres'})
                          </option>
                          {numerosProyectoLibres.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <Boton
                          variante="primary"
                          tamano="sm"
                          disabled={enviando}
                          onClick={() => asignarProyectoPendiente(p)}
                        >
                          Asignar
                        </Boton>
                        <Boton
                          variante="ghost"
                          tamano="sm"
                          disabled={enviando}
                          onClick={() => alternarExclusionShell(p.codigo, p.nombre, true)}
                        >
                          No lleva codificación
                        </Boton>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tipoActivo === 'proyecto' && proyectosExcluidos.length > 0 && (
            <div style={{ padding: '10px 18px', borderTop: '1px solid var(--line)' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setMostrarExcluidos((v) => !v)}
              >
                {mostrarExcluidos ? 'Ocultar' : 'Ver'} proyectos del Shell sin codificación ({proyectosExcluidos.length})
              </button>
              {mostrarExcluidos && (
                <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                  {proyectosExcluidos.map((ex) => (
                    <div
                      key={ex.codigo_shell}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                    >
                      <span>
                        <span className="codigo-texto">{ex.codigo_shell}</span> {ex.nombre_shell || ex.codigo_shell}
                      </span>
                      <Boton
                        variante="secondary"
                        tamano="sm"
                        disabled={enviando}
                        onClick={() => alternarExclusionShell(ex.codigo_shell, ex.nombre_shell, false)}
                      >
                        Habilitar para codificación
                      </Boton>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mostrarFormNuevo && (
            <form onSubmit={agregarSegmento} className="esquema-nuevo-form">
              <div className="filtros-avanzados" style={{ padding: 0, border: 0, background: 'transparent' }}>
                {tipoActivo === 'subproyecto' && (
                  <label className="field">
                    <span className="field-label">Proyecto padre</span>
                    <select
                      value={nuevoProyectoPadre}
                      onChange={(e) => setNuevoProyectoPadre(e.target.value)}
                    >
                      <option value="">Global (todos los proyectos)</option>
                      {proyectosParaSubproyectos.map((p) => (
                        <option key={p.codigo} value={p.codigo}>
                          {p.codigo} · {p.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span className="field-label">Código</span>
                  <input
                    type="text"
                    placeholder={`Ej. ${infoActual.ejCod}`}
                    value={nuevoCodigo}
                    onChange={(e) => setNuevoCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Nombre</span>
                  <input
                    type="text"
                    placeholder={`Ej. ${infoActual.ejNom}`}
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    required
                  />
                </label>
                {soportaVinculoShell && (
                  <label className="field">
                    <span className="field-label">
                      {tipoActivo === 'proyecto' ? 'Proyecto del Shell (opcional)' : 'Disciplina del Shell (opcional)'}
                    </span>
                    {opcionesShell.length > 0 ? (
                      <select value={nuevoShell} onChange={(e) => setNuevoShell(e.target.value)}>
                        <option value="">Sin vincular</option>
                        {opcionesShell.map((o) => (
                          <option key={o.codigo} value={o.codigo}>
                            {o.nombre}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="Sin maestros sincronizados"
                        value={nuevoShell}
                        onChange={(e) => setNuevoShell(e.target.value.toUpperCase())}
                      />
                    )}
                  </label>
                )}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                  <Boton type="submit" variante="primary" tamano="sm" cargando={enviando}>
                    <Save size={14} aria-hidden="true" />
                    Guardar
                  </Boton>
                  <Boton type="button" variante="ghost" tamano="sm" onClick={() => setMostrarFormNuevo(false)}>
                    Cancelar
                  </Boton>
                </div>
              </div>
            </form>
          )}

          <div className="buscador-bar" style={{ borderTop: '1px solid var(--line)' }}>
            <div className="search-protagonista" style={{ maxWidth: 320 }}>
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                placeholder={`Filtrar ${infoActual.titulo.toLowerCase()}…`}
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value)
                  setPagina(1)
                }}
              />
              {busqueda && (
                <button type="button" className="btn-icono btn-icono-sm" onClick={() => setBusqueda('')}>
                  <X aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="filtros-linea">
              {tipoActivo === 'subproyecto' && (
                <select
                  aria-label="Filtrar por proyecto padre"
                  value={filtroProyectoPadre}
                  onChange={(e) => {
                    setFiltroProyectoPadre(e.target.value)
                    setPagina(1)
                  }}
                >
                  <option value="__todos__">Todos los proyectos</option>
                  <option value="">Solo globales</option>
                  {proyectosParaSubproyectos.map((p) => (
                    <option key={p.codigo} value={p.codigo}>
                      {p.codigo} · {p.nombre}
                    </option>
                  ))}
                </select>
              )}
              {[
                { id: 'todos', lbl: 'Todos' },
                { id: 'activos', lbl: 'Activos' },
                { id: 'inactivos', lbl: 'Inactivos' },
                { id: 'personalizados', lbl: 'Modificados' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip ${filtroEstado === f.id ? 'is-on' : ''}`}
                  onClick={() => {
                    setFiltroEstado(f.id as typeof filtroEstado)
                    setPagina(1)
                  }}
                >
                  {f.lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap table-clean-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Código</th>
                  {mostrarColProyectoPadre && <th>Proyecto</th>}
                  <th>Nombre</th>
                  {soportaVinculoShell && <th>{tipoActivo === 'proyecto' ? 'Proyecto Shell' : 'Disciplina Shell'}</th>}
                  <th>Estado</th>
                  <th className="num">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {cargando &&
                  [0, 1, 2, 3].map((n) => (
                    <tr key={n}>
                      <td colSpan={colSpanTabla}>
                        <div className="esqueleto" style={{ height: 20 }} />
                      </td>
                    </tr>
                  ))}

                {!cargando &&
                  visibles.map((s) => {
                    const enEdicion = editandoId === s.id
                    const esGeneral = (s.tipo === 'proyecto' || s.tipo === 'subproyecto') && esValorGeneral(s.codigo)
                    const origen = estadoRespectoOriginal(s)
                    const puedeCambiarNN = enEdicion && s.tipo === 'proyecto' && s.codigo !== '00' && !s.bloqueado_por_codigos

                    return (
                      <tr key={s.id} className={!s.activo ? 'fila-inactiva' : undefined}>
                        <td>
                          <div className="celda-codigo">
                            {puedeCambiarNN ? (
                              <input
                                type="text"
                                className="input-inline"
                                style={{ width: 68 }}
                                maxLength={2}
                                value={editCodigo}
                                onChange={(e) => setEditCodigo(e.target.value.replace(/\D/g, '').slice(0, 2))}
                                title="Número NN (2 dígitos)"
                              />
                            ) : (
                              <span className="codigo-texto">{s.codigo}</span>
                            )}
                            {s.tipo === 'proyecto' && s.bloqueado_por_codigos && (
                              <span title="Ya tiene códigos emitidos; el número NN está bloqueado">
                                <Lock size={12} aria-hidden="true" />
                              </span>
                            )}
                            {esGeneral && <span className="sub-etiqueta">General</span>}
                            {origen === 'propio' && <span className="sub-etiqueta">Propio</span>}
                          </div>
                        </td>
                        {mostrarColProyectoPadre && (
                          <td>
                            {s.proyecto_codigo
                              ? `${s.proyecto_codigo} · ${mapaNombreProyectoPadre.get(s.proyecto_codigo) ?? ''}`
                              : 'Global'}
                          </td>
                        )}
                        <td className="principal">
                          {enEdicion ? (
                            <input
                              type="text"
                              className="input-inline"
                              value={editNombre}
                              onChange={(e) => setEditNombre(e.target.value)}
                              autoFocus
                            />
                          ) : (
                            s.nombre
                          )}
                        </td>
                        {soportaVinculoShell && (
                          <td>
                            {enEdicion ? (
                              opcionesShell.length > 0 ? (
                                <select
                                  className="input-inline"
                                  value={editShell}
                                  onChange={(e) => setEditShell(e.target.value)}
                                >
                                  <option value="">Sin vincular</option>
                                  {opcionesShell.map((o) => (
                                    <option key={o.codigo} value={o.codigo}>
                                      {o.nombre}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  className="input-inline"
                                  style={{ maxWidth: 120 }}
                                  value={editShell}
                                  onChange={(e) => setEditShell(e.target.value.toUpperCase())}
                                />
                              )
                            ) : s.codigo_shell ? (
                              mapaNombreShell.get(s.codigo_shell.toUpperCase()) ?? s.codigo_shell
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                        <td>
                          <button
                            type="button"
                            className={`tag-toggle ${s.activo ? 'is-on' : 'is-off'}`}
                            disabled={enviando}
                            onClick={() => alternarActivo(s)}
                            title={s.activo ? 'Clic para desactivar' : 'Clic para volver a activar'}
                          >
                            <span className="tag-punto" aria-hidden="true" />
                            {s.activo ? 'Activo' : 'Inactivo'}
                          </button>
                        </td>
                        <td className="num">
                          <div className="celda-acciones" style={{ justifyContent: 'flex-end' }}>
                            {enEdicion ? (
                              <>
                                <Boton variante="primary" tamano="sm" disabled={enviando} onClick={() => guardarEdicion(s)}>
                                  <Check aria-hidden="true" />
                                  Guardar
                                </Boton>
                                <Boton variante="ghost" tamano="sm" onClick={() => setEditandoId(null)}>
                                  Cancelar
                                </Boton>
                              </>
                            ) : (
                              <>
                                {!s.activo && (
                                  <Boton
                                    variante="secondary"
                                    tamano="sm"
                                    disabled={enviando}
                                    onClick={() => alternarActivo(s)}
                                  >
                                    <RotateCcw size={14} aria-hidden="true" />
                                    Reactivar
                                  </Boton>
                                )}
                                <Boton
                                  variante="ghost"
                                  tamano="sm"
                                  onClick={() => {
                                    setEditandoId(s.id)
                                    setEditCodigo(s.codigo)
                                    setEditNombre(s.nombre)
                                    setEditShell(s.codigo_shell)
                                    setEditOrden(s.orden)
                                  }}
                                >
                                  <Edit3 size={14} aria-hidden="true" />
                                  Editar
                                </Boton>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}

                {!cargando && visibles.length === 0 && (
                  <tr>
                    <td colSpan={colSpanTabla}>
                      <div className="vacio">
                        <p className="vacio-titulo">
                          {totalCatalogo === 0 ? 'Sin catálogo cargado' : 'Sin resultados'}
                        </p>
                        {totalCatalogo === 0 && (
                          <div className="vacio-accion">
                            <Boton variante="primary" tamano="sm" onClick={sembrarPlantilla}>
                              Cargar plantilla original
                            </Boton>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPaginas > 1 && (
            <div className="table-pie">
              <span>
                {segmentosFiltrados.length} elementos en {infoActual.titulo.toLowerCase()}
              </span>
              <div className="fila-botones">
                <Boton variante="ghost" tamano="sm" disabled={paginaSegura <= 1} onClick={() => setPagina((p) => p - 1)}>
                  <ChevronLeft aria-hidden="true" />
                  Anterior
                </Boton>
                <span className="mono" style={{ fontSize: 12.5 }}>
                  {paginaSegura} / {totalPaginas}
                </span>
                <Boton
                  variante="ghost"
                  tamano="sm"
                  disabled={paginaSegura >= totalPaginas}
                  onClick={() => setPagina((p) => p + 1)}
                >
                  Siguiente
                  <ChevronRight aria-hidden="true" />
                </Boton>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Sigla y correo */}
      {tab === 'sigla' && puedeCatalogos && (
        <ConfiguracionSiglaCard alAbrirAyuda={alAbrirAyuda} alSembrarCatalogos={() => cargarCatalogos()} />
      )}

      {/* Tab 3: Acceso y Shell */}
      {tab === 'acceso' && puedeAcceso && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="surface-clean" style={{ padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <span className="icon-badge">
                <Shield aria-hidden="true" />
              </span>
              <div style={{ display: 'grid', gap: 8 }}>
                <h2 className="panel-titulo">Roles y permisos</h2>
                <p className="tenue">
                  Los roles (<code>administrador</code>, <code>aprobador</code>, <code>generador</code>,{' '}
                  <code>consulta</code>) se asignan desde la consola central de Cereipo Shell.
                </p>
                {origenShell && (
                  <div>
                    <a
                      className="btn btn-secondary btn-sm"
                      href={`${origenShell}/administracion/`}
                      target="_top"
                      rel="noreferrer"
                    >
                      Abrir consola del Shell
                      <ExternalLink aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="surface-clean" style={{ padding: 22 }}>
            <h2 className="panel-titulo" style={{ marginBottom: 6 }}>
              Ámbitos de la organización
            </h2>
            {ambitos.length === 0 ? (
              <p className="tenue">Códigos opera a nivel de toda la organización activa.</p>
            ) : (
              <ul style={{ display: 'grid', gap: 8 }}>
                {ambitos.map((a) => (
                  <li key={a.codigo} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="codigo-texto">{a.codigo}</span>
                    <span>{a.nombre}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <Dialogo
        abierto={Boolean(modalReset)}
        alCerrar={() => setModalReset(null)}
        titulo="Restablecer a la plantilla original"
        descripcion="Se restaurará el catálogo estándar guardando antes un punto de restauración automático para poder revertir."
        acciones={
          <>
            <Boton variante="secondary" onClick={() => setModalReset(null)} disabled={enviando}>
              Cancelar
            </Boton>
            <Boton variante="primary" cargando={enviando} disabled={enviando} onClick={confirmarReset}>
              Restablecer plantilla
            </Boton>
          </>
        }
      >
        <Casilla checked={desactivarPersonalizados} onChange={(e) => setDesactivarPersonalizados(e.target.checked)}>
          Desactivar elementos personalizados fuera de la plantilla (no afecta códigos ya emitidos)
        </Casilla>
      </Dialogo>

      <HistorialCatalogoModal
        abierto={modalHistorial}
        tipoFiltro=""
        alCerrar={() => setModalHistorial(false)}
        alRevertir={() => cargarCatalogos()}
      />
    </section>
  )
}
