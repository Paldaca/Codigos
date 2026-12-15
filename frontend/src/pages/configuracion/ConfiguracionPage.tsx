import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  ExternalLink,
  FolderKanban,
  GitBranch,
  Hash,
  HelpCircle,
  History,
  Layers,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Tag,
  Trash2,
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
import {
  Aviso,
  Boton,
  CampoEnriquecido,
  Casilla,
  Dialogo,
  Etiqueta,
  TarjetaFormulario,
  VisorZoomSegmentos,
  type SegmentoVisor,
} from '../../ui/componentes'

type TabConfig = 'catalogos' | 'sigla' | 'acceso'
type PasoConfig = 'sigla' | 'proyectos' | 'catalogos' | 'acceso' | null
type TipoTecnico = 'departamento' | 'disciplina' | 'tipo_documento'
type ModoFormProyecto = 'shell' | 'subproyecto' | 'manual'

const TIPOS_TECNICOS_INFO: Record<
  TipoTecnico,
  { titulo: string; singular: string; sigla: string; ejCod: string; ejNom: string }
> = {
  departamento: {
    titulo: 'Departamentos',
    singular: 'departamento',
    sigla: 'DEPT',
    ejCod: 'OP',
    ejNom: 'Operaciones',
  },
  disciplina: {
    titulo: 'Disciplinas',
    singular: 'disciplina',
    sigla: 'DISC',
    ejCod: 'S',
    ejNom: 'Seguridad Industrial',
  },
  tipo_documento: {
    titulo: 'Tipos de documento',
    singular: 'tipo de documento',
    sigla: 'TIPO',
    ejCod: 'MEM',
    ejNom: 'Memoria de Cálculo',
  },
}

const TIPOS_TECNICOS_ORDEN: TipoTecnico[] = ['departamento', 'disciplina', 'tipo_documento']
const TODOS_TIPOS_ORDEN: TipoSegmento[] = ['proyecto', 'subproyecto', 'departamento', 'disciplina', 'tipo_documento']
const POR_PAGINA = 25

function estiloEscalon(ms: number): CSSProperties {
  return { '--d': `${ms}ms` } as CSSProperties
}

export function ConfiguracionPage({
  ruta = '',
  tabInicial = 'catalogos',
  alAbrirAyuda,
}: {
  ruta?: string
  tabInicial?: TabConfig
  alAbrirAyuda?: () => void
}) {
  const { identidad, configOrg, puede } = useIdentidad()
  const { notificar } = useAvisos()

  const esAdminOrg = identidad.tipo === 'listo' && identidad.yo.es_admin_organizacion
  const puedeCatalogos = puede('codigos:catalogos:administrar') || esAdminOrg
  const puedeAcceso = esAdminOrg || puede('codigos:administracion:gestionar')

  const proyectoUrl = useMemo(() => {
    const query = ruta.includes('?') ? ruta.split('?')[1] : window.location.search.slice(1)
    return new URLSearchParams(query).get('proyecto')?.trim().toUpperCase() ?? ''
  }, [ruta])

  const [pasoActivo, setPasoActivo] = useState<PasoConfig>(() => {
    if (proyectoUrl && puedeCatalogos) return 'proyectos'
    if (tabInicial === 'acceso' && !puedeCatalogos && puedeAcceso) return 'acceso'
    if (tabInicial === 'sigla' && puedeCatalogos) return 'sigla'
    if (configOrg && !configOrg.configurada && puedeCatalogos) return 'sigla'
    return null
  })
  const [autoEnfocadoSinSigla, setAutoEnfocadoSinSigla] = useState(false)

  // Datos de catálogos y Shell
  const [catalogos, setCatalogos] = useState<CatalogosAgrupados | null>(null)
  const [maestrosShell, setMaestrosShell] = useState<MaestroShellItem[]>([])
  const [proyectosExcluidos, setProyectosExcluidos] = useState<ProyectoShellExcluido[]>([])
  const [historialReciente, setHistorialReciente] = useState<HistorialSegmentoItem[]>([])
  const [ambitos, setAmbitos] = useState<Array<{ proyecto: string; codigo: string; nombre: string; activo: boolean }>>([])

  // Previews en el escenario interactivo de zoom
  const [siglaPreview, setSiglaPreview] = useState('')
  const [proyectoSeleccionadoCodigo, setProyectoSeleccionadoCodigo] = useState('00')
  const [subproyectoPreview, setSubproyectoPreview] = useState('0')
  const [previewTecMap, setPreviewTecMap] = useState<Partial<Record<TipoTecnico, string>>>({})

  // Estado Paso 2: Proyectos y Subproyectos
  const [modoFormProy, setModoFormProy] = useState<ModoFormProyecto>('subproyecto')
  const [eligioModoProy, setEligioModoProy] = useState(false)
  const [busquedaProy, setBusquedaProy] = useState('')
  const [nuevoProyCodigo, setNuevoProyCodigo] = useState('')
  const [nuevoProyNombre, setNuevoProyNombre] = useState('')
  const [nuevoProyShell, setNuevoProyShell] = useState('')
  const [seleccionNNPorShell, setSeleccionNNPorShell] = useState<Record<string, string>>({})
  const [mostrarExcluidos, setMostrarExcluidos] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)

  const [nuevoSubCodigo, setNuevoSubCodigo] = useState('')
  const [nuevoSubNombre, setNuevoSubNombre] = useState('')

  // Estado Paso 3: Catálogos técnicos (DEPT / DISC / TIPO)
  const [tipoTecnico, setTipoTecnico] = useState<TipoTecnico>('departamento')
  const [busquedaTec, setBusquedaTec] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activos' | 'inactivos' | 'personalizados'>('todos')
  const [pagina, setPagina] = useState(1)
  const [nuevoTecCodigo, setNuevoTecCodigo] = useState('')
  const [nuevoTecNombre, setNuevoTecNombre] = useState('')
  const [nuevoTecShell, setNuevoTecShell] = useState('')
  const [menuMasAbierto, setMenuMasAbierto] = useState(false)

  // Edición inline compartida
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [editCodigo, setEditCodigo] = useState('')
  const [editNombre, setEditNombre] = useState('')
  const [editShell, setEditShell] = useState('')
  const [editOrden, setEditOrden] = useState(0)

  const [modalReset, setModalReset] = useState(false)
  const [desactivarPersonalizados, setDesactivarPersonalizados] = useState(true)
  const [modalHistorial, setModalHistorial] = useState(false)
  const [segmentoAEliminar, setSegmentoAEliminar] = useState<Segmento | null>(null)

  const [cargando, setCargando] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (proyectoUrl && puedeCatalogos) {
      setPasoActivo('proyectos')
    }
  }, [proyectoUrl, puedeCatalogos])

  useEffect(() => {
    if (
      !autoEnfocadoSinSigla &&
      !proyectoUrl &&
      puedeCatalogos &&
      configOrg &&
      !configOrg.configurada &&
      pasoActivo === null
    ) {
      setAutoEnfocadoSinSigla(true)
      setPasoActivo('sigla')
    }
  }, [autoEnfocadoSinSigla, proyectoUrl, puedeCatalogos, configOrg, pasoActivo])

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

  const proyectosLista = useMemo(() => {
    const lista = catalogos?.proyecto ?? []
    const q = busquedaProy.trim().toLowerCase()
    if (!q) return lista
    return lista.filter(
      (p) =>
        p.codigo.toLowerCase().includes(q) ||
        p.nombre.toLowerCase().includes(q) ||
        p.codigo_shell.toLowerCase().includes(q),
    )
  }, [catalogos, busquedaProy])

  useEffect(() => {
    const lista = catalogos?.proyecto ?? []
    if (lista.length === 0) return
    if (proyectoUrl) {
      const match = lista.find((p) => p.codigo_shell.toUpperCase() === proyectoUrl)
      if (match) {
        setProyectoSeleccionadoCodigo(match.codigo)
        return
      }
    }
    if (!lista.some((p) => p.codigo === proyectoSeleccionadoCodigo)) {
      const realActivo = lista.find((p) => p.activo && p.codigo !== '00')
      setProyectoSeleccionadoCodigo(realActivo?.codigo ?? lista[0].codigo)
    }
  }, [catalogos, proyectoUrl, proyectoSeleccionadoCodigo])

  const proyectoSeleccionado = useMemo(
    () => (catalogos?.proyecto ?? []).find((p) => p.codigo === proyectoSeleccionadoCodigo) ?? null,
    [catalogos, proyectoSeleccionadoCodigo],
  )

  const subproyectosDelProyecto = useMemo(() => {
    const todos = catalogos?.subproyecto ?? []
    if (!proyectoSeleccionado || proyectoSeleccionado.codigo === '00') {
      return todos.filter((s) => !s.proyecto_codigo)
    }
    return todos.filter((s) => !s.proyecto_codigo || s.proyecto_codigo === proyectoSeleccionado.codigo)
  }, [catalogos, proyectoSeleccionado])

  useEffect(() => {
    if (!subproyectosDelProyecto.some((s) => s.codigo === subproyectoPreview)) {
      setSubproyectoPreview(subproyectosDelProyecto[0]?.codigo ?? '0')
    }
  }, [subproyectosDelProyecto, subproyectoPreview])

  const mapaOriginal = useMemo(() => {
    const map = new Map<string, Segmento>()
    for (const t of TODOS_TIPOS_ORDEN) {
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

  const segmentosTecnicosFiltrados = useMemo(() => {
    const lista = catalogos?.[tipoTecnico] ?? []
    const q = busquedaTec.trim().toLowerCase()
    return lista.filter((s) => {
      if (filtroEstado === 'activos' && !s.activo) return false
      if (filtroEstado === 'inactivos' && s.activo) return false
      if (filtroEstado === 'personalizados' && estadoRespectoOriginal(s) === 'estandar') return false
      if (!q) return true
      return (
        s.codigo.toLowerCase().includes(q) ||
        s.nombre.toLowerCase().includes(q) ||
        s.codigo_shell.toLowerCase().includes(q)
      )
    })
  }, [catalogos, tipoTecnico, busquedaTec, filtroEstado, estadoRespectoOriginal])

  const totalPaginas = Math.max(1, Math.ceil(segmentosTecnicosFiltrados.length / POR_PAGINA))
  const paginaSegura = Math.min(pagina, totalPaginas)
  const visiblesTecnicos = segmentosTecnicosFiltrados.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA)

  const ultimoReversible = useMemo(() => historialReciente.find((h) => h.reversible) ?? null, [historialReciente])
  const totalCatalogo = useMemo(
    () => (catalogos ? TODOS_TIPOS_ORDEN.reduce((acc, t) => acc + catalogos[t].length, 0) : 0),
    [catalogos],
  )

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

  const disciplinasShellDisponibles = useMemo(
    () =>
      maestrosShell
        .filter((m) => m.entidad === 'shell.disciplinas')
        .map((m) => ({
          codigo: (m.datos.codigo || m.clave || '').toUpperCase(),
          nombre: m.datos.nombre || m.datos.codigo || m.clave,
        }))
        .filter((o) => o.codigo)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [maestrosShell],
  )

  const mapaNombreProyectoShell = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of proyectosShellDisponibles) m.set(o.codigo.toUpperCase(), o.nombre)
    return m
  }, [proyectosShellDisponibles])

  const mapaNombreDisciplinaShell = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of disciplinasShellDisponibles) m.set(o.codigo.toUpperCase(), o.nombre)
    return m
  }, [disciplinasShellDisponibles])

  const pendientesShell = useMemo(() => {
    const vinculados = new Set(
      (catalogos?.proyecto ?? [])
        .filter((p) => p.activo && p.codigo_shell)
        .map((p) => p.codigo_shell.toUpperCase()),
    )
    const excluidos = new Set(proyectosExcluidos.map((e) => e.codigo_shell.toUpperCase()))
    return proyectosShellDisponibles.filter((p) => !vinculados.has(p.codigo) && !excluidos.has(p.codigo))
  }, [proyectosShellDisponibles, catalogos, proyectosExcluidos])

  useEffect(() => {
    if (!eligioModoProy && pendientesShell.length > 0) {
      setModoFormProy('shell')
    }
  }, [eligioModoProy, pendientesShell.length])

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
      if (seg) setProyectoSeleccionadoCodigo(seg.codigo)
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

  async function agregarProyectoManual(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const creado = await catalogosApi.crearSegmento({
        tipo: 'proyecto',
        codigo: nuevoProyCodigo,
        nombre: nuevoProyNombre,
        codigo_shell: nuevoProyShell,
      })
      setProyectoSeleccionadoCodigo(creado.codigo)
      notificar('Proyecto agregado', `${creado.codigo} · ${creado.nombre}`, 'ok')
      setNuevoProyCodigo('')
      setNuevoProyNombre('')
      setNuevoProyShell('')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function agregarSubproyectoAlProyecto(e: FormEvent) {
    e.preventDefault()
    if (!proyectoSeleccionado) return
    setError('')
    setEnviando(true)
    try {
      const padre = proyectoSeleccionado.codigo === '00' ? '' : proyectoSeleccionado.codigo
      const creado = await catalogosApi.crearSegmento({
        tipo: 'subproyecto',
        proyecto_codigo: padre,
        codigo: nuevoSubCodigo,
        nombre: nuevoSubNombre,
      })
      setSubproyectoPreview(creado.codigo)
      notificar('Subproyecto agregado', `${creado.codigo} · ${creado.nombre}`, 'ok')
      setNuevoSubCodigo('')
      setNuevoSubNombre('')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function agregarSegmentoTecnico(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const codCreado = nuevoTecCodigo.trim().toUpperCase()
      await catalogosApi.crearSegmento({
        tipo: tipoTecnico,
        codigo: codCreado,
        nombre: nuevoTecNombre,
        codigo_shell: nuevoTecShell,
      })
      setPreviewTecMap((prev) => ({ ...prev, [tipoTecnico]: codCreado }))
      notificar('Elemento agregado', `${codCreado} · ${nuevoTecNombre}`, 'ok')
      setNuevoTecCodigo('')
      setNuevoTecNombre('')
      setNuevoTecShell('')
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
        if (proyectoSeleccionadoCodigo === seg.codigo) {
          setProyectoSeleccionadoCodigo(codigoActual)
        }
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

  async function ejecutarLoteTecnico(accion: 'activar_todos') {
    setError('')
    setEnviando(true)
    try {
      const r = await catalogosApi.loteSegmentos({ tipo: tipoTecnico, accion })
      notificar('Cambio aplicado', `${r.actualizados} elemento(s) actualizados (reversible).`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarReset() {
    setError('')
    setEnviando(true)
    try {
      const r = await catalogosApi.restablecerPlantilla({
        tipo: '',
        desactivar_personalizados: desactivarPersonalizados,
      })
      setModalReset(false)
      notificar('Plantilla restablecida', `${r.restaurados} restaurados, ${r.desactivados} desactivados.`, 'ok')
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarEliminarSegmento() {
    if (!segmentoAEliminar) return
    setError('')
    setEnviando(true)
    try {
      await catalogosApi.eliminarSegmento(segmentoAEliminar.id)
      notificar(
        'Elemento eliminado',
        `${segmentoAEliminar.codigo} · ${segmentoAEliminar.nombre}`,
        'ok',
      )
      if (segmentoAEliminar.tipo === 'proyecto' && proyectoSeleccionadoCodigo === segmentoAEliminar.codigo) {
        setProyectoSeleccionadoCodigo('00')
      }
      setSegmentoAEliminar(null)
      cargarCatalogos()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSegmentoAEliminar(null)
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

  const origenShell = obtenerOrigenShell()
  const infoTec = TIPOS_TECNICOS_INFO[tipoTecnico]
  const anioCorto = String(new Date().getFullYear()).slice(-2)
  const bloqueadaSigla = Boolean(configOrg?.bloqueada_por_codigos)

  const modoProyEfectivo: ModoFormProyecto =
    modoFormProy === 'shell' && pendientesShell.length === 0 && !eligioModoProy ? 'subproyecto' : modoFormProy

  const siglaMostrada =
    (pasoActivo === 'sigla' ? siglaPreview.trim().toUpperCase() : '') ||
    (configOrg?.sigla ? configOrg.sigla.toUpperCase() : 'SIGLA')

  const nnBase =
    proyectoSeleccionado?.codigo ||
    catalogos?.proyecto.find((p) => p.activo && p.codigo !== '00')?.codigo ||
    '00'
  const nnMostrado =
    pasoActivo === 'proyectos' && modoProyEfectivo === 'manual' && nuevoProyCodigo.trim()
      ? nuevoProyCodigo.trim().padStart(2, '0')
      : nnBase

  const subMostrado =
    pasoActivo === 'proyectos' && modoProyEfectivo === 'subproyecto' && nuevoSubCodigo.trim()
      ? nuevoSubCodigo.trim().toUpperCase()
      : subproyectoPreview || '0'

  const deptMostrado =
    (pasoActivo === 'catalogos' && tipoTecnico === 'departamento' && nuevoTecCodigo.trim()) ||
    previewTecMap.departamento ||
    catalogos?.departamento.find((d) => d.activo)?.codigo ||
    'IN'
  const discMostrado =
    (pasoActivo === 'catalogos' && tipoTecnico === 'disciplina' && nuevoTecCodigo.trim()) ||
    previewTecMap.disciplina ||
    catalogos?.disciplina.find((d) => d.activo)?.codigo ||
    'C'
  const tipoMostrado =
    (pasoActivo === 'catalogos' && tipoTecnico === 'tipo_documento' && nuevoTecCodigo.trim()) ||
    previewTecMap.tipo_documento ||
    catalogos?.tipo_documento.find((t) => t.activo)?.codigo ||
    'PLA'

  const conteoDepto = (catalogos?.departamento ?? []).filter((d) => d.activo).length
  const conteoDisc = (catalogos?.disciplina ?? []).filter((d) => d.activo).length
  const conteoTipo = (catalogos?.tipo_documento ?? []).filter((t) => t.activo).length
  const conteoProyectosReales = (catalogos?.proyecto ?? []).filter((p) => p.activo && p.codigo !== '00').length

  const activoVisorId =
    pasoActivo === 'sigla'
      ? 'sigla'
      : pasoActivo === 'proyectos'
        ? 'nn'
        : pasoActivo === 'catalogos'
          ? tipoTecnico
          : null

  const segmentosVisor: SegmentoVisor[] = [
    {
      id: 'sigla',
      valor: siglaMostrada,
      etiqueta: 'Sigla',
      tituloZoom: 'Prefijo fijo de la organización',
      descripcionZoom: bloqueadaSigla
        ? 'Bloqueada e inmutable porque ya existen códigos emitidos.'
        : 'Identifica a tu empresa al inicio de cada código emitido.',
      insigniaZoom: (
        <Etiqueta tono={configOrg?.configurada ? 'ok' : 'warn'} punto>
          {configOrg?.configurada ? 'Paso 1 · Configurada' : 'Paso 1 · Pendiente'}
        </Etiqueta>
      ),
    },
    {
      id: 'aa',
      valor: anioCorto,
      etiqueta: 'Año',
      esAuto: true,
      notaAuto: 'El año (AA) se calcula automáticamente según la fecha del documento.',
    },
    {
      id: 'nn',
      valor: nnMostrado,
      etiqueta: 'Proyecto',
      grupo: 'proyectos',
      tituloZoom: proyectoSeleccionado
        ? `${proyectoSeleccionado.codigo} · ${proyectoSeleccionado.nombre}`
        : 'Proyectos y subproyectos',
      descripcionZoom: 'Asigna el número NN a cada proyecto del Shell y administra sus frentes (S).',
      insigniaZoom: (
        <Etiqueta tono={pendientesShell.length > 0 ? 'warn' : 'ok'} punto>
          {pendientesShell.length > 0
            ? `Paso 2 · ${pendientesShell.length} pendiente(s) del Shell`
            : `Paso 2 · ${conteoProyectosReales} proyecto(s)`}
        </Etiqueta>
      ),
    },
    {
      id: 's',
      valor: subMostrado,
      etiqueta: 'Subproy.',
      grupo: 'proyectos',
    },
    {
      id: 'departamento',
      valor: deptMostrado,
      etiqueta: 'Depto.',
      tituloZoom: 'Departamentos emisores',
      descripcionZoom: 'Área u oficina responsable que origina el documento o plano.',
      insigniaZoom: (
        <Etiqueta tono={conteoDepto > 0 ? 'ok' : 'warn'} punto>
          {`Paso 3 · ${conteoDepto} departamentos`}
        </Etiqueta>
      ),
    },
    {
      id: 'disciplina',
      valor: discMostrado,
      etiqueta: 'Disciplina',
      tituloZoom: 'Disciplinas técnicas',
      descripcionZoom: 'Especialidad de ingeniería o gestión vinculable con Cereipo Shell.',
      insigniaZoom: (
        <Etiqueta tono={conteoDisc > 0 ? 'ok' : 'warn'} punto>
          {`Paso 3 · ${conteoDisc} disciplinas`}
        </Etiqueta>
      ),
    },
    {
      id: 'tipo_documento',
      valor: tipoMostrado,
      etiqueta: 'Tipo',
      tituloZoom: 'Tipos de documento',
      descripcionZoom: 'Clase de entregable (ej. Plano, Memoria, Especificación, Informe).',
      insigniaZoom: (
        <Etiqueta tono={conteoTipo > 0 ? 'ok' : 'warn'} punto>
          {`Paso 3 · ${conteoTipo} tipos activos`}
        </Etiqueta>
      ),
    },
    {
      id: 'ccc',
      valor: '001',
      etiqueta: 'Consec.',
      esAuto: true,
      notaAuto: 'El consecutivo (CCC) lo asigna atómicamente el motor sin repetir ni reutilizar anulados.',
    },
  ]

  function seleccionarDesdeVisor(id: string | null) {
    setEditandoId(null)
    setMenuMasAbierto(false)
    if (id === null) {
      setPasoActivo(null)
      return
    }
    if (id === 'sigla') {
      setPasoActivo('sigla')
      return
    }
    if (id === 'nn' || id === 's') {
      setPasoActivo('proyectos')
      return
    }
    if (id === 'departamento' || id === 'disciplina' || id === 'tipo_documento') {
      setTipoTecnico(id)
      setPagina(1)
      setBusquedaTec('')
      setNuevoTecCodigo('')
      setNuevoTecNombre('')
      setNuevoTecShell('')
      setPasoActivo('catalogos')
    }
  }

  const panelDerechoVisor =
    pasoActivo === 'sigla' ? (
      <ConfiguracionSiglaCard
        embebida
        alAbrirAyuda={alAbrirAyuda}
        alSembrarCatalogos={() => cargarCatalogos()}
        alCambiarSigla={setSiglaPreview}
        alContinuar={() => setPasoActivo('proyectos')}
        alCerrar={() => setPasoActivo(null)}
      />
    ) : pasoActivo === 'proyectos' ? (
      <TarjetaFormulario
        embebida
        icono={<FolderKanban size={18} />}
        titulo="Proyectos (NN) y Subproyectos (S)"
        subtitulo="Vincula proyectos desde el Shell o crea frentes viendo el código actualizarse en vivo."
        estado={
          <Boton
            variante="ghost"
            tamano="sm"
            cargando={sincronizando}
            disabled={sincronizando || enviando}
            onClick={sincronizarDelShell}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Sincronizar Shell
          </Boton>
        }
      >
        <div className="form-col-compacta">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className="segmented-mod" role="tablist" aria-label="Modo de alta de proyecto">
              <button
                type="button"
                role="tab"
                aria-selected={modoProyEfectivo === 'shell'}
                className={`segmented-mod-btn ${modoProyEfectivo === 'shell' ? 'is-activo' : ''}`}
                onClick={() => {
                  setEligioModoProy(true)
                  setModoFormProy('shell')
                }}
              >
                Del Shell
                {pendientesShell.length > 0 && <span className="segmented-mod-badge">{pendientesShell.length}</span>}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modoProyEfectivo === 'subproyecto'}
                className={`segmented-mod-btn ${modoProyEfectivo === 'subproyecto' ? 'is-activo' : ''}`}
                onClick={() => {
                  setEligioModoProy(true)
                  setModoFormProy('subproyecto')
                }}
              >
                Nuevo subproyecto ({nnBase})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modoProyEfectivo === 'manual'}
                className={`segmented-mod-btn ${modoProyEfectivo === 'manual' ? 'is-activo' : ''}`}
                onClick={() => {
                  setEligioModoProy(true)
                  setModoFormProy('manual')
                }}
              >
                Proyecto manual
              </button>
            </div>

            {totalCatalogo === 0 && (
              <Boton variante="secondary" tamano="sm" cargando={enviando} onClick={sembrarPlantilla}>
                <Database size={14} aria-hidden="true" />
                Plantilla base
              </Boton>
            )}
          </div>

          {modoProyEfectivo === 'shell' && (
            <>
              {pendientesShell.length > 0 ? (
                <>
                  <div className="pendientes-shell-lista">
                    {pendientesShell.map((p) => {
                      const esDestacado = proyectoUrl === p.codigo
                      const nnElegido = seleccionNNPorShell[p.codigo] ?? ''
                      return (
                        <div
                          key={p.codigo}
                          className={`pendiente-shell-item ${esDestacado ? 'is-destacado' : ''}`}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <span className="codigo-texto">{p.codigo}</span>
                            <span className="texto-truncado" style={{ fontWeight: 600, fontSize: 13.5 }}>
                              {p.nombre}
                            </span>
                            {esDestacado && <Etiqueta tono="info">Solicitado</Etiqueta>}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <select
                              className="pendiente-shell-select"
                              aria-label={`Número para ${p.nombre}`}
                              value={nnElegido}
                              onChange={(e) =>
                                setSeleccionNNPorShell((prev) => ({ ...prev, [p.codigo]: e.target.value }))
                              }
                            >
                              <option value="">Auto ({numerosProyectoLibres[0] ?? '—'})</option>
                              {numerosProyectoLibres.map((n) => (
                                <option key={n} value={n}>
                                  NN {n}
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
                              Sin código
                            </Boton>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="form-acciones-pastel">
                    <Boton variante="primary" tamano="sm" disabled={enviando} onClick={asignarTodosPendientes}>
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Asignar todos automáticamente
                    </Boton>
                    <Boton
                      variante="ghost"
                      tamano="sm"
                      onClick={() => {
                        setTipoTecnico('departamento')
                        setPasoActivo('catalogos')
                      }}
                    >
                      Pasar a Catálogos técnicos
                      <ArrowRight className="btn-flecha" size={14} aria-hidden="true" />
                    </Boton>
                  </div>
                </>
              ) : (
                <div className="form-col-compacta">
                  <Aviso tono="success">
                    Todos los proyectos activos de Cereipo Shell ya tienen número NN asignado o están marcados sin
                    codificación.
                  </Aviso>
                  <div className="form-acciones-pastel">
                    <Boton
                      variante="secondary"
                      tamano="sm"
                      onClick={() => {
                        setEligioModoProy(true)
                        setModoFormProy('subproyecto')
                      }}
                    >
                      <Plus size={14} aria-hidden="true" />
                      Agregar subproyecto a {nnBase}
                    </Boton>
                    <Boton
                      variante="ghost"
                      tamano="sm"
                      onClick={() => {
                        setTipoTecnico('departamento')
                        setPasoActivo('catalogos')
                      }}
                    >
                      Pasar a Catálogos técnicos
                      <ArrowRight className="btn-flecha" size={14} aria-hidden="true" />
                    </Boton>
                  </div>
                </div>
              )}
            </>
          )}

          {modoProyEfectivo === 'subproyecto' && (
            <form onSubmit={agregarSubproyectoAlProyecto} className="form-col-compacta">
              <div className="rejilla-campos-compacta">
                <CampoEnriquecido
                  type="text"
                  etiqueta="Código / Letra (S)"
                  pista={proyectoSeleccionado?.codigo === '00' ? 'Global' : `Para NN ${nnBase}`}
                  icono={<Hash size={15} />}
                  contadorMax={2}
                  monoespaciado
                  placeholder="Ej. A, B, 1"
                  maxLength={2}
                  value={nuevoSubCodigo}
                  onChange={(e) =>
                    setNuevoSubCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2))
                  }
                  disabled={!proyectoSeleccionado}
                  required
                />
                <CampoEnriquecido
                  type="text"
                  etiqueta="Nombre del frente o subproyecto"
                  icono={<GitBranch size={15} />}
                  placeholder="Ej. Planta Norte, Fase II"
                  value={nuevoSubNombre}
                  onChange={(e) => setNuevoSubNombre(e.target.value)}
                  disabled={!proyectoSeleccionado}
                  required
                />
              </div>

              <div className="form-acciones-pastel">
                <Boton
                  type="submit"
                  variante="primary"
                  tamano="sm"
                  cargando={enviando}
                  disabled={enviando || !proyectoSeleccionado}
                >
                  <Plus size={14} aria-hidden="true" />
                  Guardar subproyecto en {proyectoSeleccionado?.codigo ?? nnBase}
                </Boton>
                <Boton
                  type="button"
                  variante="ghost"
                  tamano="sm"
                  onClick={() => {
                    setTipoTecnico('departamento')
                    setPasoActivo('catalogos')
                  }}
                >
                  Pasar a Catálogos técnicos
                  <ArrowRight className="btn-flecha" size={14} aria-hidden="true" />
                </Boton>
              </div>
            </form>
          )}

          {modoProyEfectivo === 'manual' && (
            <form onSubmit={agregarProyectoManual} className="form-col-compacta">
              <div className="rejilla-campos-compacta">
                <CampoEnriquecido
                  type="text"
                  etiqueta="Número NN"
                  pista={numerosProyectoLibres[0] ? `Sugerido: ${numerosProyectoLibres[0]}` : '2 dígitos'}
                  icono={<Hash size={15} />}
                  contadorMax={2}
                  monoespaciado
                  placeholder="Ej. 01"
                  maxLength={2}
                  value={nuevoProyCodigo}
                  onChange={(e) => setNuevoProyCodigo(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  required
                />
                <CampoEnriquecido
                  type="text"
                  etiqueta="Nombre del proyecto"
                  icono={<FolderKanban size={15} />}
                  placeholder="Ej. Ampliación Subestación"
                  value={nuevoProyNombre}
                  onChange={(e) => setNuevoProyNombre(e.target.value)}
                  required
                />
              </div>

              {proyectosShellDisponibles.length > 0 && (
                <label className="field-select-rich">
                  <span className="field-rich-top">
                    <span className="field-rich-label">Vincular con proyecto de Cereipo Shell</span>
                    <span className="field-rich-pista">Opcional</span>
                  </span>
                  <select value={nuevoProyShell} onChange={(e) => setNuevoProyShell(e.target.value)}>
                    <option value="">Sin vincular</option>
                    {proyectosShellDisponibles.map((o) => (
                      <option key={o.codigo} value={o.codigo}>
                        {o.codigo} · {o.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="form-acciones-pastel">
                <Boton type="submit" variante="primary" tamano="sm" cargando={enviando} disabled={enviando}>
                  <Plus size={14} aria-hidden="true" />
                  Crear proyecto
                </Boton>
                <Boton
                  type="button"
                  variante="ghost"
                  tamano="sm"
                  onClick={() => {
                    setTipoTecnico('departamento')
                    setPasoActivo('catalogos')
                  }}
                >
                  Pasar a Catálogos técnicos
                  <ArrowRight className="btn-flecha" size={14} aria-hidden="true" />
                </Boton>
              </div>
            </form>
          )}
        </div>
      </TarjetaFormulario>
    ) : pasoActivo === 'catalogos' ? (
      <TarjetaFormulario
        embebida
        icono={<Layers size={18} />}
        titulo={`Catálogo · ${infoTec.titulo}`}
        subtitulo="Alterna entre segmentos técnicos o registra un nuevo código en tiempo real."
        estado={
          <div className="fila-botones" style={{ position: 'relative' }}>
            {ultimoReversible && (
              <Boton variante="ghost" tamano="sm" disabled={enviando} onClick={() => void deshacerUltimo()}>
                <RotateCcw size={14} aria-hidden="true" />
                Deshacer
              </Boton>
            )}
            <Boton
              variante="ghost"
              tamano="sm"
              aria-label="Más opciones del catálogo"
              aria-expanded={menuMasAbierto}
              onClick={() => setMenuMasAbierto((v) => !v)}
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </Boton>
            {menuMasAbierto && (
              <div className="config-menu-mas" role="menu">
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
                {totalCatalogo === 0 ? (
                  <button
                    type="button"
                    className="config-menu-item"
                    disabled={enviando}
                    onClick={() => {
                      setMenuMasAbierto(false)
                      void sembrarPlantilla()
                    }}
                  >
                    <Database size={14} aria-hidden="true" />
                    Cargar plantilla original
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="config-menu-item"
                      disabled={enviando}
                      onClick={() => {
                        setMenuMasAbierto(false)
                        void ejecutarLoteTecnico('activar_todos')
                      }}
                    >
                      <Check size={14} aria-hidden="true" />
                      Activar todos en {infoTec.titulo}
                    </button>
                    <button
                      type="button"
                      className="config-menu-item"
                      disabled={enviando}
                      onClick={() => {
                        setMenuMasAbierto(false)
                        setModalReset(true)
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
        }
      >
        <div className="form-col-compacta">
          <div className="segmented-mod" role="tablist" aria-label="Segmentos técnicos">
            {TIPOS_TECNICOS_ORDEN.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tipoTecnico === t}
                className={`segmented-mod-btn ${tipoTecnico === t ? 'is-activo' : ''}`}
                onClick={() => {
                  setTipoTecnico(t)
                  setPagina(1)
                  setEditandoId(null)
                  setBusquedaTec('')
                  setNuevoTecCodigo('')
                  setNuevoTecNombre('')
                  setNuevoTecShell('')
                  setMenuMasAbierto(false)
                }}
              >
                {TIPOS_TECNICOS_INFO[t].titulo}
                <span className="segmented-mod-badge">
                  {(catalogos?.[t] ?? []).filter((s) => s.activo).length}
                </span>
              </button>
            ))}
          </div>

          <form onSubmit={agregarSegmentoTecnico} className="form-col-compacta">
            <div className="rejilla-campos-compacta">
              <CampoEnriquecido
                type="text"
                etiqueta={`Código (${infoTec.sigla})`}
                pista="Mayúsculas"
                icono={<Hash size={15} />}
                contadorMax={10}
                monoespaciado
                placeholder={`Ej. ${infoTec.ejCod}`}
                value={nuevoTecCodigo}
                onChange={(e) =>
                  setNuevoTecCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))
                }
                required
              />
              <CampoEnriquecido
                type="text"
                etiqueta={`Nombre de ${infoTec.singular}`}
                icono={<Tag size={15} />}
                placeholder={`Ej. ${infoTec.ejNom}`}
                value={nuevoTecNombre}
                onChange={(e) => setNuevoTecNombre(e.target.value)}
                required
              />
            </div>

            {tipoTecnico === 'disciplina' && (
              <label className="field-select-rich">
                <span className="field-rich-top">
                  <span className="field-rich-label">Disciplina equivalente en Cereipo Shell</span>
                  <span className="field-rich-pista">Opcional (solo si aplica a personal)</span>
                </span>
                {disciplinasShellDisponibles.length > 0 ? (
                  <select value={nuevoTecShell} onChange={(e) => setNuevoTecShell(e.target.value)}>
                    <option value="">Sin vincular</option>
                    {disciplinasShellDisponibles.map((o) => (
                      <option key={o.codigo} value={o.codigo}>
                        {o.codigo} · {o.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="input-inline"
                    placeholder="Ej. CIV o CIV,EST (opcional)"
                    value={nuevoTecShell}
                    onChange={(e) => setNuevoTecShell(e.target.value.toUpperCase())}
                  />
                )}
              </label>
            )}

            <div className="form-acciones-pastel">
              <div className="fila-botones">
                <Boton type="submit" variante="primary" tamano="sm" cargando={enviando} disabled={enviando}>
                  <Plus size={14} aria-hidden="true" />
                  Agregar a {infoTec.titulo}
                </Boton>
                {totalCatalogo === 0 && (
                  <Boton
                    type="button"
                    variante="secondary"
                    tamano="sm"
                    cargando={enviando}
                    onClick={sembrarPlantilla}
                  >
                    <Database size={14} aria-hidden="true" />
                    Cargar plantilla estándar
                  </Boton>
                )}
              </div>

              <Boton type="button" variante="ghost" tamano="sm" onClick={() => setModalHistorial(true)}>
                <History size={14} aria-hidden="true" />
                Historial
              </Boton>
            </div>
          </form>
        </div>
      </TarjetaFormulario>
    ) : null

  return (
    <section className="pagina-clean">
      <header className="cabecera-clean">
        <div>
          <h1>Configuración de Códigos</h1>
          <p className="tenue">
            Selecciona cualquier segmento del código para acercarte y configurarlo con vista previa en vivo.
          </p>
        </div>

        <div className="fila-botones">
          {alAbrirAyuda && (
            <Boton variante="ghost" tamano="sm" onClick={alAbrirAyuda}>
              <HelpCircle size={15} aria-hidden="true" />
              Guía del motor
            </Boton>
          )}
          {puedeAcceso && (
            <Boton
              variante={pasoActivo === 'acceso' ? 'primary' : 'secondary'}
              tamano="sm"
              onClick={() => {
                setEditandoId(null)
                setPasoActivo((prev) => (prev === 'acceso' ? null : 'acceso'))
              }}
            >
              <Shield size={14} aria-hidden="true" />
              Acceso y Shell
            </Boton>
          )}
        </div>
      </header>

      {error && <Aviso tono="error">{error}</Aviso>}

      {/* Escenario interactivo de zoom de 8 segmentos + formulario compacto a la derecha */}
      {puedeCatalogos && (
        <VisorZoomSegmentos
          segmentos={segmentosVisor}
          activoId={activoVisorId}
          alSeleccionar={seleccionarDesdeVisor}
          kicker="Código vivo de tu organización · Haz clic en un segmento para hacer zoom"
          panelDerecho={panelDerechoVisor}
        />
      )}

      {/* Vista panorámica: 4 tarjetas guía con entrada escalonada */}
      {pasoActivo === null && puedeCatalogos && (
        <div className="config-pasos-grid">
          <button
            type="button"
            className="config-paso-card rev"
            style={estiloEscalon(0)}
            onClick={() => setPasoActivo('sigla')}
          >
            <div>
              <div className="config-paso-head" style={{ marginBottom: 12 }}>
                <span className="config-paso-kicker">
                  <span className="icon-badge-mod" style={{ width: 30, height: 30 }}>
                    <Sparkles size={15} aria-hidden="true" />
                  </span>
                  <span className="config-paso-num">Paso 1</span>
                </span>
                {configOrg?.configurada ? (
                  <Etiqueta tono="ok" punto>
                    Lista ({configOrg.sigla})
                  </Etiqueta>
                ) : (
                  <Etiqueta tono="warn" punto>
                    Pendiente
                  </Etiqueta>
                )}
              </div>
              <h2 className="config-paso-titulo">Sigla y notificaciones</h2>
              <p className="config-paso-desc">
                Prefijo fijo de la organización, avisos automáticos por correo y carga inicial de catálogos.
              </p>
            </div>
            <span className="config-paso-cta">
              Acercar segmento Sigla
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            className="config-paso-card rev"
            style={estiloEscalon(45)}
            onClick={() => setPasoActivo('proyectos')}
          >
            <div>
              <div className="config-paso-head" style={{ marginBottom: 12 }}>
                <span className="config-paso-kicker">
                  <span className="icon-badge-mod" style={{ width: 30, height: 30 }}>
                    <FolderKanban size={15} aria-hidden="true" />
                  </span>
                  <span className="config-paso-num">Paso 2</span>
                </span>
                {pendientesShell.length > 0 ? (
                  <Etiqueta tono="warn" punto>
                    {pendientesShell.length} pendiente(s)
                  </Etiqueta>
                ) : (
                  <Etiqueta tono="ok" punto>
                    {conteoProyectosReales} proyecto(s)
                  </Etiqueta>
                )}
              </div>
              <h2 className="config-paso-titulo">Proyectos y subproyectos</h2>
              <p className="config-paso-desc">
                Asigna números (NN) a los proyectos de Cereipo Shell y define los frentes (S) propios de cada uno.
              </p>
            </div>
            <span className="config-paso-cta">
              Acercar Proyecto y Subproy.
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            className="config-paso-card rev"
            style={estiloEscalon(90)}
            onClick={() => setPasoActivo('catalogos')}
          >
            <div>
              <div className="config-paso-head" style={{ marginBottom: 12 }}>
                <span className="config-paso-kicker">
                  <span className="icon-badge-mod" style={{ width: 30, height: 30 }}>
                    <Layers size={15} aria-hidden="true" />
                  </span>
                  <span className="config-paso-num">Paso 3</span>
                </span>
                <Etiqueta tono={conteoDepto + conteoDisc + conteoTipo > 0 ? 'ok' : 'warn'} punto>
                  {conteoDepto + conteoDisc + conteoTipo} activos
                </Etiqueta>
              </div>
              <h2 className="config-paso-titulo">Catálogos técnicos base</h2>
              <p className="config-paso-desc">
                Departamentos ({conteoDepto}), Disciplinas ({conteoDisc}) y Tipos de documento ({conteoTipo}).
              </p>
            </div>
            <span className="config-paso-cta">
              Acercar catálogos técnicos
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>

          {puedeAcceso && (
            <button
              type="button"
              className="config-paso-card rev"
              style={estiloEscalon(135)}
              onClick={() => setPasoActivo('acceso')}
            >
              <div>
                <div className="config-paso-head" style={{ marginBottom: 12 }}>
                  <span className="config-paso-kicker">
                    <span className="icon-badge-mod" style={{ width: 30, height: 30 }}>
                      <Shield size={15} aria-hidden="true" />
                    </span>
                    <span className="config-paso-num">Paso 4</span>
                  </span>
                  <Etiqueta tono="muted">Gobernanza</Etiqueta>
                </div>
                <h2 className="config-paso-titulo">Acceso y Shell</h2>
                <p className="config-paso-desc">
                  Consulta roles, permisos federados y ámbitos de la organización en Cereipo Shell.
                </p>
              </div>
              <span className="config-paso-cta">
                Revisar permisos
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            </button>
          )}
        </div>
      )}

      {/* Detalle debajo del zoom en Paso 2: Explorador Maestro-Detalle de Proyectos y Subproyectos */}
      {pasoActivo === 'proyectos' && puedeCatalogos && (
        <div className="config-explorador-card rev" style={estiloEscalon(40)}>
          {proyectosExcluidos.length > 0 && (
            <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--line)', background: 'var(--mod-tint)' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setMostrarExcluidos((v) => !v)}
              >
                {mostrarExcluidos ? 'Ocultar' : 'Ver'} proyectos del Shell marcados sin codificación (
                {proyectosExcluidos.length})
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

          <div className="config-maestro-detalle">
            {/* Izquierda: Lista de Proyectos */}
            <div className="config-panel-proyectos">
              <div className="buscador-bar">
                <div className="search-protagonista">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar por NN o nombre…"
                    value={busquedaProy}
                    onChange={(e) => setBusquedaProy(e.target.value)}
                  />
                  {busquedaProy && (
                    <button type="button" className="btn-icono btn-icono-sm" onClick={() => setBusquedaProy('')}>
                      <X aria-hidden="true" />
                    </button>
                  )}
                </div>
                <span className="tenue" style={{ fontSize: 12 }}>
                  Selecciona un proyecto para ver sus frentes
                </span>
              </div>

              <div className="table-wrap table-clean-wrap">
                <table className="table table-compacta">
                  <thead>
                    <tr>
                      <th>NN</th>
                      <th>Proyecto</th>
                      <th>Estado</th>
                      <th className="num">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cargando &&
                      [0, 1, 2].map((n) => (
                        <tr key={n}>
                          <td colSpan={4}>
                            <div className="esqueleto" style={{ height: 20 }} />
                          </td>
                        </tr>
                      ))}

                    {!cargando &&
                      proyectosLista.map((s) => {
                        const enEdicion = editandoId === s.id
                        const seleccionado = proyectoSeleccionado?.codigo === s.codigo
                        const esGeneral = esValorGeneral(s.codigo)
                        const puedeCambiarNN = enEdicion && s.codigo !== '00' && !s.bloqueado_por_codigos

                        return (
                          <tr
                            key={s.id}
                            className={[
                              !s.activo ? 'fila-inactiva' : '',
                              seleccionado ? 'fila-proyecto-seleccionada' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            onClick={() => setProyectoSeleccionadoCodigo(s.codigo)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td>
                              <div className="celda-codigo">
                                {puedeCambiarNN ? (
                                  <input
                                    type="text"
                                    className="input-inline"
                                    style={{ width: 62 }}
                                    maxLength={2}
                                    value={editCodigo}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => setEditCodigo(e.target.value.replace(/\D/g, '').slice(0, 2))}
                                  />
                                ) : (
                                  <span className="codigo-texto">{s.codigo}</span>
                                )}
                                {s.bloqueado_por_codigos && (
                                  <span title="Ya tiene códigos emitidos; el número NN está bloqueado">
                                    <Lock size={12} aria-hidden="true" />
                                  </span>
                                )}
                                {esGeneral && <span className="sub-etiqueta">General</span>}
                              </div>
                            </td>
                            <td className="principal">
                              {enEdicion ? (
                                <div style={{ display: 'grid', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="text"
                                    className="input-inline"
                                    value={editNombre}
                                    onChange={(e) => setEditNombre(e.target.value)}
                                    autoFocus
                                  />
                                  {proyectosShellDisponibles.length > 0 ? (
                                    <select
                                      className="input-inline"
                                      value={editShell}
                                      onChange={(e) => setEditShell(e.target.value)}
                                    >
                                      <option value="">Sin vincular a Shell</option>
                                      {proyectosShellDisponibles.map((o) => (
                                        <option key={o.codigo} value={o.codigo}>
                                          Shell: {o.nombre}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      className="input-inline"
                                      placeholder="Código Shell"
                                      value={editShell}
                                      onChange={(e) => setEditShell(e.target.value.toUpperCase())}
                                    />
                                  )}
                                </div>
                              ) : (
                                <div>
                                  <div>{s.nombre}</div>
                                  {s.codigo_shell && (
                                    <small className="tenue">
                                      Shell: {mapaNombreProyectoShell.get(s.codigo_shell.toUpperCase()) ?? s.codigo_shell}
                                    </small>
                                  )}
                                </div>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className={`tag-toggle ${s.activo ? 'is-on' : 'is-off'}`}
                                disabled={enviando}
                                onClick={() => alternarActivo(s)}
                              >
                                <span className="tag-punto" aria-hidden="true" />
                                {s.activo ? 'Activo' : 'Inactivo'}
                              </button>
                            </td>
                            <td className="num" onClick={(e) => e.stopPropagation()}>
                              <div className="celda-acciones" style={{ justifyContent: 'flex-end' }}>
                                {enEdicion ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-icono btn-icono-sm es-primario"
                                      aria-label="Guardar cambios"
                                      title="Guardar"
                                      disabled={enviando}
                                      onClick={() => guardarEdicion(s)}
                                    >
                                      <Check aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-icono btn-icono-sm"
                                      aria-label="Cancelar edición"
                                      title="Cancelar"
                                      onClick={() => setEditandoId(null)}
                                    >
                                      <X aria-hidden="true" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-icono btn-icono-sm"
                                      aria-label={`Editar proyecto ${s.codigo}`}
                                      title="Editar"
                                      onClick={() => {
                                        setEditandoId(s.id)
                                        setEditCodigo(s.codigo)
                                        setEditNombre(s.nombre)
                                        setEditShell(s.codigo_shell)
                                        setEditOrden(s.orden)
                                      }}
                                    >
                                      <Edit3 aria-hidden="true" />
                                    </button>
                                    {!esGeneral && !s.bloqueado_por_codigos && (
                                      <button
                                        type="button"
                                        className="btn-icono btn-icono-sm es-peligro"
                                        aria-label={`Eliminar proyecto ${s.codigo}`}
                                        title="Eliminar proyecto sin códigos asociados"
                                        disabled={enviando}
                                        onClick={() => setSegmentoAEliminar(s)}
                                      >
                                        <Trash2 aria-hidden="true" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Derecha: Subproyectos del proyecto seleccionado */}
            <div className="config-panel-subproyectos">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <h3 className="panel-titulo" style={{ fontSize: 15 }}>
                    Subproyectos de{' '}
                    {proyectoSeleccionado ? `${proyectoSeleccionado.codigo} · ${proyectoSeleccionado.nombre}` : '—'}
                  </h3>
                  <p className="tenue" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                    {proyectoSeleccionado?.codigo === '00'
                      ? 'Los subproyectos globales (como 0) aplican en todos los proyectos.'
                      : 'Haz clic en un frente para previsualizarlo en el zoom superior.'}
                  </p>
                </div>
                {proyectoSeleccionado && modoProyEfectivo !== 'subproyecto' && (
                  <Boton
                    variante="secondary"
                    tamano="sm"
                    onClick={() => {
                      setEligioModoProy(true)
                      setModoFormProy('subproyecto')
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Nuevo frente
                  </Boton>
                )}
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                {subproyectosDelProyecto.map((sub) => {
                  const enEdicionSub = editandoId === sub.id
                  const esGlobal = !sub.proyecto_codigo
                  const esActual = subMostrado === sub.codigo
                  return (
                    <div
                      key={sub.id}
                      className={`subproyecto-item ${esActual ? 'is-activa' : ''}`}
                      onClick={() => setSubproyectoPreview(sub.codigo)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                        <span className="codigo-texto">{sub.codigo}</span>
                        {enEdicionSub ? (
                          <input
                            type="text"
                            className="input-inline"
                            value={editNombre}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditNombre(e.target.value)}
                            autoFocus
                          />
                        ) : (
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{sub.nombre}</div>
                            <small className="tenue">
                              {esGlobal ? 'Global (aplica a todos)' : `Exclusivo de NN ${sub.proyecto_codigo}`}
                            </small>
                          </div>
                        )}
                      </div>

                      <div className="celda-acciones" onClick={(e) => e.stopPropagation()}>
                        {enEdicionSub ? (
                          <>
                            <button
                              type="button"
                              className="btn-icono btn-icono-sm es-primario"
                              aria-label="Guardar subproyecto"
                              title="Guardar"
                              disabled={enviando}
                              onClick={() => guardarEdicion(sub)}
                            >
                              <Check aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn-icono btn-icono-sm"
                              aria-label="Cancelar edición"
                              title="Cancelar"
                              onClick={() => setEditandoId(null)}
                            >
                              <X aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className={`tag-toggle ${sub.activo ? 'is-on' : 'is-off'}`}
                              disabled={enviando}
                              onClick={() => alternarActivo(sub)}
                            >
                              <span className="tag-punto" aria-hidden="true" />
                              {sub.activo ? 'Activo' : 'Inactivo'}
                            </button>
                            <button
                              type="button"
                              className="btn-icono btn-icono-sm"
                              aria-label={`Editar subproyecto ${sub.codigo}`}
                              title="Editar"
                              onClick={() => {
                                setEditandoId(sub.id)
                                setEditCodigo(sub.codigo)
                                setEditNombre(sub.nombre)
                                setEditShell('')
                                setEditOrden(sub.orden)
                              }}
                            >
                              <Edit3 aria-hidden="true" />
                            </button>
                            {!(esGlobal && sub.codigo === '0') && !sub.bloqueado_por_codigos ? (
                              <button
                                type="button"
                                className="btn-icono btn-icono-sm es-peligro"
                                aria-label={`Eliminar subproyecto ${sub.codigo}`}
                                title="Eliminar subproyecto sin códigos asociados"
                                disabled={enviando}
                                onClick={() => setSegmentoAEliminar(sub)}
                              >
                                <Trash2 aria-hidden="true" />
                              </button>
                            ) : (
                              sub.bloqueado_por_codigos && (
                                <span title="Ya tiene códigos emitidos; no se puede eliminar" className="tenue">
                                  <Lock size={12} aria-hidden="true" />
                                </span>
                              )
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
                {!cargando && subproyectosDelProyecto.length === 0 && (
                  <p className="tenue" style={{ margin: 0 }}>
                    No hay subproyectos cargados todavía.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detalle debajo del zoom en Paso 3: Tabla interactiva del catálogo técnico activo */}
      {pasoActivo === 'catalogos' && puedeCatalogos && (
        <div className="config-explorador-card rev" style={estiloEscalon(40)}>
          <div className="buscador-bar">
            <div className="search-protagonista" style={{ maxWidth: 340 }}>
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                placeholder={`Filtrar ${infoTec.titulo.toLowerCase()}…`}
                value={busquedaTec}
                onChange={(e) => {
                  setBusquedaTec(e.target.value)
                  setPagina(1)
                }}
              />
              {busquedaTec && (
                <button type="button" className="btn-icono btn-icono-sm" onClick={() => setBusquedaTec('')}>
                  <X aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="filtros-linea">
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
            <table className="table table-compacta">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  {tipoTecnico === 'disciplina' && <th>Disciplina Shell</th>}
                  <th>Estado</th>
                  <th className="num">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {!cargando &&
                  visiblesTecnicos.map((s) => {
                    const enEdicion = editandoId === s.id
                    const origen = estadoRespectoOriginal(s)
                    const enFocoPreview = previewTecMap[tipoTecnico] === s.codigo
                    return (
                      <tr
                        key={s.id}
                        className={[
                          !s.activo ? 'fila-inactiva' : '',
                          enFocoPreview ? 'fila-proyecto-seleccionada' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => setPreviewTecMap((prev) => ({ ...prev, [tipoTecnico]: s.codigo }))}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          <div className="celda-codigo">
                            <span className="codigo-texto">{s.codigo}</span>
                            {origen === 'propio' && <span className="sub-etiqueta">Propio</span>}
                          </div>
                        </td>
                        <td className="principal">
                          {enEdicion ? (
                            <input
                              type="text"
                              className="input-inline"
                              value={editNombre}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setEditNombre(e.target.value)}
                              autoFocus
                            />
                          ) : (
                            s.nombre
                          )}
                        </td>
                        {tipoTecnico === 'disciplina' && (
                          <td onClick={(e) => e.stopPropagation()}>
                            {enEdicion ? (
                              disciplinasShellDisponibles.length > 0 ? (
                                <select
                                  className="input-inline"
                                  value={editShell}
                                  onChange={(e) => setEditShell(e.target.value)}
                                >
                                  <option value="">Sin vincular</option>
                                  {disciplinasShellDisponibles.map((o) => (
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
                              mapaNombreDisciplinaShell.get(s.codigo_shell.toUpperCase()) ?? s.codigo_shell
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                        <td onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={`tag-toggle ${s.activo ? 'is-on' : 'is-off'}`}
                            disabled={enviando}
                            onClick={() => alternarActivo(s)}
                          >
                            <span className="tag-punto" aria-hidden="true" />
                            {s.activo ? 'Activo' : 'Inactivo'}
                          </button>
                        </td>
                        <td className="num" onClick={(e) => e.stopPropagation()}>
                          <div className="celda-acciones" style={{ justifyContent: 'flex-end' }}>
                            {enEdicion ? (
                              <>
                                <button
                                  type="button"
                                  className="btn-icono btn-icono-sm es-primario"
                                  aria-label="Guardar cambios"
                                  title="Guardar"
                                  disabled={enviando}
                                  onClick={() => guardarEdicion(s)}
                                >
                                  <Check aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="btn-icono btn-icono-sm"
                                  aria-label="Cancelar edición"
                                  title="Cancelar"
                                  onClick={() => setEditandoId(null)}
                                >
                                  <X aria-hidden="true" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="btn-icono btn-icono-sm"
                                  aria-label={`Editar ${s.codigo}`}
                                  title="Editar"
                                  onClick={() => {
                                    setEditandoId(s.id)
                                    setEditCodigo(s.codigo)
                                    setEditNombre(s.nombre)
                                    setEditShell(s.codigo_shell)
                                    setEditOrden(s.orden)
                                  }}
                                >
                                  <Edit3 aria-hidden="true" />
                                </button>
                                {!s.bloqueado_por_codigos ? (
                                  <button
                                    type="button"
                                    className="btn-icono btn-icono-sm es-peligro"
                                    aria-label={`Eliminar ${s.codigo}`}
                                    title="Eliminar elemento sin códigos asociados"
                                    disabled={enviando}
                                    onClick={() => setSegmentoAEliminar(s)}
                                  >
                                    <Trash2 aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span title="Ya tiene códigos emitidos; no se puede eliminar" className="tenue">
                                    <Lock size={12} aria-hidden="true" />
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}

                {!cargando && visiblesTecnicos.length === 0 && (
                  <tr>
                    <td colSpan={tipoTecnico === 'disciplina' ? 5 : 4}>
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
                {segmentosTecnicosFiltrados.length} elementos en {infoTec.titulo.toLowerCase()}
              </span>
              <div className="fila-botones">
                <Boton
                  variante="ghost"
                  tamano="sm"
                  disabled={paginaSegura <= 1}
                  onClick={() => setPagina((p) => p - 1)}
                >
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

      {/* Paso 4: Acceso y Shell */}
      {pasoActivo === 'acceso' && puedeAcceso && (
        <div style={{ display: 'grid', gap: 16 }}>
          <TarjetaFormulario
            className="rev"
            icono={<Shield size={18} />}
            titulo="Roles y permisos federados"
            subtitulo="La asignación de roles vive centralizada en Cereipo Shell."
            estado={
              puedeCatalogos ? (
                <Boton variante="ghost" tamano="sm" onClick={() => setPasoActivo(null)}>
                  <ArrowLeft size={14} aria-hidden="true" />
                  Volver al código completo
                </Boton>
              ) : undefined
            }
          >
            <div className="form-col-compacta">
              <p className="tenue" style={{ margin: 0, fontSize: 13.5 }}>
                Los roles (<code>administrador</code>, <code>aprobador</code>, <code>generador</code>,{' '}
                <code>consulta</code>) y los administradores de organización se gestionan desde la consola de Accesos y
                roles en Cereipo Shell.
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
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          </TarjetaFormulario>

          <TarjetaFormulario
            className="rev"
            icono={<Layers size={18} />}
            titulo="Ámbitos activos de la organización"
            subtitulo="Alcance en el que opera el motor de codificación."
          >
            {ambitos.length === 0 ? (
              <p className="tenue" style={{ margin: 0, fontSize: 13.5 }}>
                Códigos opera de manera transversal a nivel de toda la organización activa.
              </p>
            ) : (
              <ul style={{ display: 'grid', gap: 8, margin: 0, padding: 0, listStyle: 'none' }}>
                {ambitos.map((a) => (
                  <li key={a.codigo} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="codigo-texto">{a.codigo}</span>
                    <span>{a.nombre}</span>
                  </li>
                ))}
              </ul>
            )}
          </TarjetaFormulario>
        </div>
      )}

      <Dialogo
        abierto={modalReset}
        alCerrar={() => setModalReset(false)}
        titulo="Restablecer a la plantilla original"
        descripcion="Se restaurará el catálogo estándar guardando antes un punto de restauración automático para poder revertir."
        acciones={
          <>
            <Boton variante="secondary" onClick={() => setModalReset(false)} disabled={enviando}>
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

      <Dialogo
        abierto={segmentoAEliminar !== null}
        alCerrar={() => setSegmentoAEliminar(null)}
        titulo={
          segmentoAEliminar
            ? `Eliminar ${segmentoAEliminar.codigo} · ${segmentoAEliminar.nombre}`
            : 'Eliminar elemento'
        }
        descripcion="Esta acción quitará el elemento del catálogo porque aún no tiene códigos emitidos asociados."
        acciones={
          <>
            <Boton variante="secondary" onClick={() => setSegmentoAEliminar(null)} disabled={enviando}>
              Cancelar
            </Boton>
            <Boton variante="primary" cargando={enviando} disabled={enviando} onClick={confirmarEliminarSegmento}>
              <Trash2 size={14} aria-hidden="true" />
              Eliminar definitivamente
            </Boton>
          </>
        }
      >
        <p className="tenue" style={{ margin: 0, fontSize: 13.5 }}>
          Si prefieres conservarlo para referencia futura sin emitir nuevos códigos con él, puedes desactivarlo desde su
          etiqueta de estado en lugar de eliminarlo.
        </p>
      </Dialogo>
    </section>
  )
}
