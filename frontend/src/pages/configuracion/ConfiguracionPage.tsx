import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  ExternalLink,
  HelpCircle,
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
import { Aviso, Boton, Casilla, Dialogo, Etiqueta } from '../../ui/componentes'

type TabConfig = 'catalogos' | 'sigla' | 'acceso'
type PasoConfig = 'sigla' | 'proyectos' | 'catalogos' | 'acceso' | null
type TipoTecnico = 'departamento' | 'disciplina' | 'tipo_documento'

const TIPOS_TECNICOS_INFO: Record<TipoTecnico, { titulo: string; sigla: string; ejCod: string; ejNom: string }> = {
  departamento: { titulo: 'Departamentos', sigla: 'DEPT', ejCod: 'OP', ejNom: 'Operaciones' },
  disciplina: { titulo: 'Disciplinas', sigla: 'DISC', ejCod: 'S', ejNom: 'Seguridad' },
  tipo_documento: { titulo: 'Tipos de documento', sigla: 'TIPO', ejCod: 'MEM', ejNom: 'Memoria de Cálculo' },
}

const TIPOS_TECNICOS_ORDEN: TipoTecnico[] = ['departamento', 'disciplina', 'tipo_documento']
const TODOS_TIPOS_ORDEN: TipoSegmento[] = ['proyecto', 'subproyecto', 'departamento', 'disciplina', 'tipo_documento']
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

  // Previews en el código vivo
  const [siglaPreview, setSiglaPreview] = useState('')
  const [proyectoSeleccionadoCodigo, setProyectoSeleccionadoCodigo] = useState('00')
  const [subproyectoPreview, setSubproyectoPreview] = useState('0')
  const [notaAutoSegmento, setNotaAutoSegmento] = useState('')

  // Estado Paso 2: Proyectos y Subproyectos
  const [busquedaProy, setBusquedaProy] = useState('')
  const [mostrarNuevoProy, setMostrarNuevoProy] = useState(false)
  const [nuevoProyCodigo, setNuevoProyCodigo] = useState('')
  const [nuevoProyNombre, setNuevoProyNombre] = useState('')
  const [nuevoProyShell, setNuevoProyShell] = useState('')
  const [seleccionNNPorShell, setSeleccionNNPorShell] = useState<Record<string, string>>({})
  const [mostrarExcluidos, setMostrarExcluidos] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)

  const [mostrarNuevoSub, setMostrarNuevoSub] = useState(false)
  const [nuevoSubCodigo, setNuevoSubCodigo] = useState('')
  const [nuevoSubNombre, setNuevoSubNombre] = useState('')

  // Estado Paso 3: Catálogos técnicos (DEPT / DISC / TIPO)
  const [tipoTecnico, setTipoTecnico] = useState<TipoTecnico>('departamento')
  const [busquedaTec, setBusquedaTec] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activos' | 'inactivos' | 'personalizados'>('todos')
  const [pagina, setPagina] = useState(1)
  const [mostrarFormNuevoTec, setMostrarFormNuevoTec] = useState(false)
  const [nuevoTecCodigo, setNuevoTecCodigo] = useState('')
  const [nuevoTecNombre, setNuevoTecNombre] = useState('')
  const [nuevoTecShell, setNuevoTecShell] = useState('')
  const [menuMasAbierto, setMenuMasAbierto] = useState(false)

  // Edición inline compartida para cualquier segmento
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [editCodigo, setEditCodigo] = useState('')
  const [editNombre, setEditNombre] = useState('')
  const [editShell, setEditShell] = useState('')
  const [editOrden, setEditOrden] = useState(0)

  const [modalReset, setModalReset] = useState(false)
  const [desactivarPersonalizados, setDesactivarPersonalizados] = useState(true)
  const [modalHistorial, setModalHistorial] = useState(false)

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

  // Seleccionar automáticamente un proyecto relevante si existe o viene por URL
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
      setMostrarNuevoProy(false)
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
      setMostrarNuevoSub(false)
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
      await catalogosApi.crearSegmento({
        tipo: tipoTecnico,
        codigo: nuevoTecCodigo,
        nombre: nuevoTecNombre,
        codigo_shell: nuevoTecShell,
      })
      notificar('Elemento agregado', `${nuevoTecCodigo} · ${nuevoTecNombre}`, 'ok')
      setNuevoTecCodigo('')
      setNuevoTecNombre('')
      setNuevoTecShell('')
      setMostrarFormNuevoTec(false)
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
  const siglaMostrada =
    (pasoActivo === 'sigla' ? siglaPreview.trim().toUpperCase() : '') ||
    (configOrg?.sigla ? configOrg.sigla.toUpperCase() : 'SIGLA')
  const nnMostrado =
    proyectoSeleccionado?.codigo ||
    catalogos?.proyecto.find((p) => p.activo && p.codigo !== '00')?.codigo ||
    '00'
  const subMostrado = subproyectoPreview || '0'
  const deptMostrado = catalogos?.departamento.find((d) => d.activo)?.codigo || 'IN'
  const discMostrado = catalogos?.disciplina.find((d) => d.activo)?.codigo || 'C'
  const tipoMostrado = catalogos?.tipo_documento.find((t) => t.activo)?.codigo || 'PLA'

  const focoCodigo =
    pasoActivo === 'sigla'
      ? 'sigla'
      : pasoActivo === 'proyectos'
        ? 'proyectos'
        : pasoActivo === 'catalogos'
          ? tipoTecnico
          : null

  const tieneFoco = focoCodigo !== null

  const claseSegmento = (id: 'sigla' | 'nn' | 's' | 'departamento' | 'disciplina' | 'tipo_documento') => {
    if (!tieneFoco) return 'codigo-seg'
    if (focoCodigo === id) return 'codigo-seg is-enfocado'
    if (focoCodigo === 'proyectos' && (id === 'nn' || id === 's')) return 'codigo-seg is-enfocado'
    return 'codigo-seg is-atenuado'
  }

  const conteoDepto = (catalogos?.departamento ?? []).filter((d) => d.activo).length
  const conteoDisc = (catalogos?.disciplina ?? []).filter((d) => d.activo).length
  const conteoTipo = (catalogos?.tipo_documento ?? []).filter((t) => t.activo).length
  const conteoProyectosReales = (catalogos?.proyecto ?? []).filter((p) => p.activo && p.codigo !== '00').length

  const tituloPasoActual =
    pasoActivo === 'sigla'
      ? 'Paso 1 · Sigla de la organización y notificaciones'
      : pasoActivo === 'proyectos'
        ? 'Paso 2 · Proyectos del Shell y sus subproyectos'
        : pasoActivo === 'catalogos'
          ? `Paso 3 · Catálogos técnicos (${infoTec.titulo})`
          : pasoActivo === 'acceso'
            ? 'Paso 4 · Acceso y Shell'
            : null

  return (
    <section className="pagina-clean">
      <header className="cabecera-clean">
        <div>
          <h1>Configuración de Códigos</h1>
          <p className="tenue">
            Haz clic en cualquier segmento del código o sigue los pasos en orden para dejar lista tu empresa.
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
                setNotaAutoSegmento('')
                setPasoActivo((prev) => (prev === 'acceso' ? null : 'acceso'))
              }}
            >
              <Shield size={14} aria-hidden="true" />
              Acceso y Shell
            </Boton>
          )}
        </div>
      </header>

      {/* Visor interactivo del código con zoom por segmento */}
      {puedeCatalogos && (
        <div className="surface-clean codigo-visor-card">
          <div className="codigo-visor-top">
            <div className="codigo-visor-pista">
              {tituloPasoActual ? (
                <>
                  Configurando: <strong>{tituloPasoActual}</strong>
                </>
              ) : (
                'Vista completa del código · Selecciona un segmento para acercarte y configurarlo.'
              )}
            </div>
            {pasoActivo !== null && (
              <Boton
                variante="ghost"
                tamano="sm"
                onClick={() => {
                  setNotaAutoSegmento('')
                  setEditandoId(null)
                  setPasoActivo(null)
                }}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Ver código completo
              </Boton>
            )}
          </div>

          <div className={`codigo-visor ${tieneFoco ? 'tiene-foco' : ''}`} role="group" aria-label="Estructura del código">
            <button
              type="button"
              className={claseSegmento('sigla')}
              onClick={() => {
                setNotaAutoSegmento('')
                setPasoActivo('sigla')
              }}
            >
              <span className="codigo-seg-valor">{siglaMostrada}</span>
              <span className="codigo-seg-lbl">Sigla</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={`codigo-seg es-auto ${tieneFoco ? 'is-atenuado' : ''}`}
              onClick={() => setNotaAutoSegmento('El año (AA) se calcula automáticamente según el año del documento.')}
            >
              <span className="codigo-seg-valor">{anioCorto}</span>
              <span className="codigo-seg-lbl">Año</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={claseSegmento('nn')}
              onClick={() => {
                setNotaAutoSegmento('')
                setPasoActivo('proyectos')
              }}
            >
              <span className="codigo-seg-valor">{nnMostrado}</span>
              <span className="codigo-seg-lbl">Proyecto</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={claseSegmento('s')}
              onClick={() => {
                setNotaAutoSegmento('')
                setPasoActivo('proyectos')
              }}
            >
              <span className="codigo-seg-valor">{subMostrado}</span>
              <span className="codigo-seg-lbl">Subproy.</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={claseSegmento('departamento')}
              onClick={() => {
                setNotaAutoSegmento('')
                setTipoTecnico('departamento')
                setPagina(1)
                setPasoActivo('catalogos')
              }}
            >
              <span className="codigo-seg-valor">{deptMostrado}</span>
              <span className="codigo-seg-lbl">Depto.</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={claseSegmento('disciplina')}
              onClick={() => {
                setNotaAutoSegmento('')
                setTipoTecnico('disciplina')
                setPagina(1)
                setPasoActivo('catalogos')
              }}
            >
              <span className="codigo-seg-valor">{discMostrado}</span>
              <span className="codigo-seg-lbl">Disciplina</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={claseSegmento('tipo_documento')}
              onClick={() => {
                setNotaAutoSegmento('')
                setTipoTecnico('tipo_documento')
                setPagina(1)
                setPasoActivo('catalogos')
              }}
            >
              <span className="codigo-seg-valor">{tipoMostrado}</span>
              <span className="codigo-seg-lbl">Tipo</span>
            </button>
            <span className="codigo-seg-sep">-</span>
            <button
              type="button"
              className={`codigo-seg es-auto ${tieneFoco ? 'is-atenuado' : ''}`}
              onClick={() =>
                setNotaAutoSegmento('El consecutivo (CCC) lo asigna automáticamente el motor atómico sin repetir números.')
              }
            >
              <span className="codigo-seg-valor">001</span>
              <span className="codigo-seg-lbl">Auto</span>
            </button>
          </div>

          {notaAutoSegmento && <Aviso tono="info">{notaAutoSegmento}</Aviso>}
        </div>
      )}

      {error && <Aviso tono="error">{error}</Aviso>}

      {/* Vista panorámica: 4 pasos guiados */}
      {pasoActivo === null && puedeCatalogos && (
        <div className="config-pasos-grid">
          <button type="button" className="config-paso-card" onClick={() => setPasoActivo('sigla')}>
            <div className="config-paso-head">
              <span className="config-paso-num">Paso 1</span>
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
              Define el prefijo único de tu empresa, el correo de avisos y carga el catálogo inicial.
            </p>
          </button>

          <button type="button" className="config-paso-card" onClick={() => setPasoActivo('proyectos')}>
            <div className="config-paso-head">
              <span className="config-paso-num">Paso 2</span>
              {pendientesShell.length > 0 ? (
                <Etiqueta tono="warn" punto>
                  {pendientesShell.length} pendiente(s) del Shell
                </Etiqueta>
              ) : (
                <Etiqueta tono="ok" punto>
                  {conteoProyectosReales} proyecto(s)
                </Etiqueta>
              )}
            </div>
            <h2 className="config-paso-titulo">Proyectos y subproyectos</h2>
            <p className="config-paso-desc">
              Asigna números (NN) a los proyectos del Shell y administra los subproyectos propios de cada uno.
            </p>
          </button>

          <button type="button" className="config-paso-card" onClick={() => setPasoActivo('catalogos')}>
            <div className="config-paso-head">
              <span className="config-paso-num">Paso 3</span>
              <Etiqueta tono={conteoDepto + conteoDisc + conteoTipo > 0 ? 'ok' : 'warn'} punto>
                {conteoDepto + conteoDisc + conteoTipo} activos
              </Etiqueta>
            </div>
            <h2 className="config-paso-titulo">Catálogos técnicos base</h2>
            <p className="config-paso-desc">
              Departamentos ({conteoDepto}), Disciplinas ({conteoDisc}) y Tipos de documento ({conteoTipo}).
            </p>
          </button>

          {puedeAcceso && (
            <button type="button" className="config-paso-card" onClick={() => setPasoActivo('acceso')}>
              <div className="config-paso-head">
                <span className="config-paso-num">Paso 4</span>
                <Etiqueta tono="muted">Opcional</Etiqueta>
              </div>
              <h2 className="config-paso-titulo">Acceso y Shell</h2>
              <p className="config-paso-desc">
                Consulta roles, permisos y ámbitos configurados en Cereipo Shell.
              </p>
            </button>
          )}
        </div>
      )}

      {/* Paso 1: Sigla y notificaciones */}
      {pasoActivo === 'sigla' && puedeCatalogos && (
        <ConfiguracionSiglaCard
          alAbrirAyuda={alAbrirAyuda}
          alSembrarCatalogos={() => cargarCatalogos()}
          alCambiarSigla={setSiglaPreview}
          alContinuar={() => setPasoActivo('proyectos')}
          alCerrar={() => setPasoActivo(null)}
        />
      )}

      {/* Paso 2: Proyectos del Shell y Subproyectos por proyecto */}
      {pasoActivo === 'proyectos' && puedeCatalogos && (
        <div className="surface-clean">
          <div className="config-cat-top">
            <div>
              <h2 className="panel-titulo">Proyectos (NN) y sus Subproyectos (S)</h2>
              <p className="tenue" style={{ margin: '2px 0 0', fontSize: 13 }}>
                Asigna un número NN a los proyectos del Shell y selecciona uno para gestionar sus subproyectos.
              </p>
            </div>
            <div className="fila-botones">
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
              {totalCatalogo === 0 && (
                <Boton variante="secondary" tamano="sm" cargando={enviando} onClick={sembrarPlantilla}>
                  <Database size={14} aria-hidden="true" />
                  Cargar plantilla base
                </Boton>
              )}
              <Boton variante="ghost" tamano="sm" onClick={() => setPasoActivo('catalogos')}>
                Ir a Catálogos base →
              </Boton>
            </div>
          </div>

          {pendientesShell.length > 0 && (
            <div
              style={{
                padding: '14px 18px',
                borderTop: '1px solid var(--line)',
                background: 'var(--bg-soft)',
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
                    Asígnales el siguiente NN libre, elige uno manualmente o márcalos como sin codificación.
                  </p>
                </div>
                <Boton variante="primary" tamano="sm" disabled={enviando} onClick={asignarTodosPendientes}>
                  <CheckCircle2 size={14} aria-hidden="true" />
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
                        borderRadius: 'var(--r-sm)',
                        border: esDestacado ? '1.5px solid var(--accent-600)' : '1px solid var(--line)',
                        background: 'var(--surface)',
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
                          <option value="">Automático ({numerosProyectoLibres[0] ?? 'sin libres'})</option>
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

          {proyectosExcluidos.length > 0 && (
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

          <div className="config-maestro-detalle">
            {/* Panel izquierdo: Proyectos */}
            <div className="config-panel-proyectos">
              <div className="buscador-bar">
                <div className="search-protagonista" style={{ maxWidth: 260 }}>
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar proyecto…"
                    value={busquedaProy}
                    onChange={(e) => setBusquedaProy(e.target.value)}
                  />
                  {busquedaProy && (
                    <button type="button" className="btn-icono btn-icono-sm" onClick={() => setBusquedaProy('')}>
                      <X aria-hidden="true" />
                    </button>
                  )}
                </div>
                <Boton variante="secondary" tamano="sm" onClick={() => setMostrarNuevoProy((v) => !v)}>
                  <Plus size={14} aria-hidden="true" />
                  Nuevo manual
                </Boton>
              </div>

              {mostrarNuevoProy && (
                <form onSubmit={agregarProyectoManual} className="esquema-nuevo-form">
                  <div className="filtros-avanzados" style={{ padding: 0, border: 0, background: 'transparent' }}>
                    <label className="field">
                      <span className="field-label">NN</span>
                      <input
                        type="text"
                        placeholder="Ej. 01"
                        maxLength={2}
                        value={nuevoProyCodigo}
                        onChange={(e) => setNuevoProyCodigo(e.target.value.replace(/\D/g, '').slice(0, 2))}
                        required
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Nombre</span>
                      <input
                        type="text"
                        placeholder="Ej. Planta Norte"
                        value={nuevoProyNombre}
                        onChange={(e) => setNuevoProyNombre(e.target.value)}
                        required
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Proyecto Shell (opcional)</span>
                      {proyectosShellDisponibles.length > 0 ? (
                        <select value={nuevoProyShell} onChange={(e) => setNuevoProyShell(e.target.value)}>
                          <option value="">Sin vincular</option>
                          {proyectosShellDisponibles.map((o) => (
                            <option key={o.codigo} value={o.codigo}>
                              {o.nombre}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="Código Shell"
                          value={nuevoProyShell}
                          onChange={(e) => setNuevoProyShell(e.target.value.toUpperCase())}
                        />
                      )}
                    </label>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                      <Boton type="submit" variante="primary" tamano="sm" cargando={enviando}>
                        <Save size={14} aria-hidden="true" />
                        Guardar
                      </Boton>
                      <Boton type="button" variante="ghost" tamano="sm" onClick={() => setMostrarNuevoProy(false)}>
                        Cancelar
                      </Boton>
                    </div>
                  </div>
                </form>
              )}

              <div className="table-wrap table-clean-wrap">
                <table className="table">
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
                                    <Boton variante="primary" tamano="sm" disabled={enviando} onClick={() => guardarEdicion(s)}>
                                      <Check aria-hidden="true" />
                                    </Boton>
                                    <Boton variante="ghost" tamano="sm" onClick={() => setEditandoId(null)}>
                                      <X size={14} aria-hidden="true" />
                                    </Boton>
                                  </>
                                ) : (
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

            {/* Panel derecho: Subproyectos del proyecto seleccionado */}
            <div className="config-panel-subproyectos">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <h3 className="panel-titulo" style={{ fontSize: 15 }}>
                    Subproyectos de {proyectoSeleccionado ? `${proyectoSeleccionado.codigo} · ${proyectoSeleccionado.nombre}` : '—'}
                  </h3>
                  <p className="tenue" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                    {proyectoSeleccionado?.codigo === '00'
                      ? 'Los subproyectos globales (como 0) aplican en todos los proyectos.'
                      : 'Incluye el base global (0) más los frentes específicos de este proyecto.'}
                  </p>
                </div>
                {proyectoSeleccionado && (
                  <Boton variante="primary" tamano="sm" onClick={() => setMostrarNuevoSub((v) => !v)}>
                    <Plus size={14} aria-hidden="true" />
                    Agregar
                  </Boton>
                )}
              </div>

              {mostrarNuevoSub && proyectoSeleccionado && (
                <form
                  onSubmit={agregarSubproyectoAlProyecto}
                  style={{
                    display: 'grid',
                    gap: 10,
                    padding: 12,
                    borderRadius: 'var(--r-sm)',
                    border: '1px solid var(--line)',
                    background: 'var(--surface)',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8 }}>
                    <label className="field">
                      <span className="field-label">Letra (S)</span>
                      <input
                        type="text"
                        placeholder="Ej. A"
                        maxLength={2}
                        value={nuevoSubCodigo}
                        onChange={(e) => setNuevoSubCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2))}
                        required
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Nombre del frente / subproyecto</span>
                      <input
                        type="text"
                        placeholder="Ej. Planta Norte"
                        value={nuevoSubNombre}
                        onChange={(e) => setNuevoSubNombre(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <div className="fila-botones">
                    <Boton type="submit" variante="primary" tamano="sm" cargando={enviando}>
                      <Save size={14} aria-hidden="true" />
                      Guardar subproyecto
                    </Boton>
                    <Boton type="button" variante="ghost" tamano="sm" onClick={() => setMostrarNuevoSub(false)}>
                      Cancelar
                    </Boton>
                  </div>
                </form>
              )}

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
                            <div style={{ fontWeight: 500 }}>{sub.nombre}</div>
                            <small className="tenue">{esGlobal ? 'Global (aplica a todos)' : `Exclusivo de ${sub.proyecto_codigo}`}</small>
                          </div>
                        )}
                      </div>

                      <div className="celda-acciones" onClick={(e) => e.stopPropagation()}>
                        {enEdicionSub ? (
                          <>
                            <Boton variante="primary" tamano="sm" disabled={enviando} onClick={() => guardarEdicion(sub)}>
                              <Check aria-hidden="true" />
                            </Boton>
                            <Boton variante="ghost" tamano="sm" onClick={() => setEditandoId(null)}>
                              <X size={14} aria-hidden="true" />
                            </Boton>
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
                            <Boton
                              variante="ghost"
                              tamano="sm"
                              onClick={() => {
                                setEditandoId(sub.id)
                                setEditCodigo(sub.codigo)
                                setEditNombre(sub.nombre)
                                setEditShell('')
                                setEditOrden(sub.orden)
                              }}
                            >
                              <Edit3 size={14} aria-hidden="true" />
                            </Boton>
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

      {/* Paso 3: Catálogos técnicos base (DEPT / DISC / TIPO) */}
      {pasoActivo === 'catalogos' && puedeCatalogos && (
        <div className="surface-clean">
          <div className="config-cat-top">
            <div className="nav-subtabs" role="tablist">
              {TIPOS_TECNICOS_ORDEN.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tipoTecnico === t}
                  className={`chip ${tipoTecnico === t ? 'is-on' : ''}`}
                  onClick={() => {
                    setTipoTecnico(t)
                    setPagina(1)
                    setEditandoId(null)
                    setBusquedaTec('')
                    setMenuMasAbierto(false)
                  }}
                >
                  {TIPOS_TECNICOS_INFO[t].titulo}
                  <span className="chip-cuenta">{(catalogos?.[t] ?? []).filter((s) => s.activo).length}</span>
                </button>
              ))}
            </div>

            <div className="fila-botones" style={{ position: 'relative' }}>
              {totalCatalogo === 0 && (
                <Boton variante="secondary" tamano="sm" cargando={enviando} onClick={sembrarPlantilla}>
                  <Database size={15} aria-hidden="true" />
                  Cargar plantilla original
                </Boton>
              )}
              <Boton variante="primary" tamano="sm" onClick={() => setMostrarFormNuevoTec((v) => !v)}>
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
                        Activar todos en esta pestaña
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
          </div>

          {mostrarFormNuevoTec && (
            <form onSubmit={agregarSegmentoTecnico} className="esquema-nuevo-form">
              <div className="filtros-avanzados" style={{ padding: 0, border: 0, background: 'transparent' }}>
                <label className="field">
                  <span className="field-label">Código</span>
                  <input
                    type="text"
                    placeholder={`Ej. ${infoTec.ejCod}`}
                    value={nuevoTecCodigo}
                    onChange={(e) => setNuevoTecCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Nombre</span>
                  <input
                    type="text"
                    placeholder={`Ej. ${infoTec.ejNom}`}
                    value={nuevoTecNombre}
                    onChange={(e) => setNuevoTecNombre(e.target.value)}
                    required
                  />
                </label>
                {tipoTecnico === 'disciplina' && (
                  <label className="field">
                    <span className="field-label">Disciplina del Shell (opcional)</span>
                    {disciplinasShellDisponibles.length > 0 ? (
                      <select value={nuevoTecShell} onChange={(e) => setNuevoTecShell(e.target.value)}>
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
                        placeholder="Código Shell (ej. CIV)"
                        value={nuevoTecShell}
                        onChange={(e) => setNuevoTecShell(e.target.value.toUpperCase())}
                      />
                    )}
                  </label>
                )}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                  <Boton type="submit" variante="primary" tamano="sm" cargando={enviando}>
                    <Save size={14} aria-hidden="true" />
                    Guardar
                  </Boton>
                  <Boton type="button" variante="ghost" tamano="sm" onClick={() => setMostrarFormNuevoTec(false)}>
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
            <table className="table">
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
                    return (
                      <tr key={s.id} className={!s.activo ? 'fila-inactiva' : undefined}>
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
                              onChange={(e) => setEditNombre(e.target.value)}
                              autoFocus
                            />
                          ) : (
                            s.nombre
                          )}
                        </td>
                        {tipoTecnico === 'disciplina' && (
                          <td>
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
                        <td>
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

      {/* Paso 4: Acceso y Shell */}
      {pasoActivo === 'acceso' && puedeAcceso && (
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
    </section>
  )
}
