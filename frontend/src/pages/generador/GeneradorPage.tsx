import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  ListChecks,
  Plus,
} from 'lucide-react'
import { BannerSinSigla } from '../../components/BannerSinSigla'
import { esValorGeneral } from '../../components/motorCodigosInfo'
import { useAvisos } from '../../context/AvisosContext'
import { useIdentidad } from '../../context/IdentidadContext'
import {
  CATALOGO_ORIGINAL,
  catalogoEstaVacio,
  obtenerAniosOriginales,
  resolverCatalogoConOriginal,
} from '../../data/catalogoOriginal'
import { catalogosApi } from '../../services/catalogos'
import { registroApi, type ItemGenerar } from '../../services/registro'
import type { CatalogosAgrupados, Segmento } from '../../types/catalogos'
import type { CodigoItem, PrevisualizacionItem } from '../../types/registro'
import { Aviso, Boton, Dialogo } from '../../ui/componentes'
import { SelectorBuscable, type OpcionSelector } from '../../ui/SelectorBuscable'

const CLAVE_ULTIMO = 'cereipo-codigos-ultimo-uso'

function leerUltimoUso(): Partial<Pick<ItemGenerar, 'departamento' | 'disciplina' | 'tipo_documento'>> {
  try {
    const raw = window.localStorage.getItem(CLAVE_ULTIMO)
    return raw ? (JSON.parse(raw) as Partial<Pick<ItemGenerar, 'departamento' | 'disciplina' | 'tipo_documento'>>) : {}
  } catch {
    return {}
  }
}

function guardarUltimoUso(item: ItemGenerar) {
  try {
    window.localStorage.setItem(
      CLAVE_ULTIMO,
      JSON.stringify({
        departamento: item.departamento,
        disciplina: item.disciplina,
        tipo_documento: item.tipo_documento,
      }),
    )
  } catch {
    // Sin almacenamiento disponible.
  }
}

function nuevaClaveIdempotencia(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ui-${crypto.randomUUID()}`
  }
  return `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function encontrarCodigoGeneral(lista: Segmento[], fallback: string): string {
  return lista.find((s) => esValorGeneral(s.codigo))?.codigo ?? lista[0]?.codigo ?? fallback
}

function crearFormularioInicial(catalogos: CatalogosAgrupados): ItemGenerar {
  const ult = leerUltimoUso()
  const proyGen = encontrarCodigoGeneral(catalogos.proyecto, '00')
  const subGen = encontrarCodigoGeneral(catalogos.subproyecto, '0')
  const tieneDepto = ult.departamento && catalogos.departamento.some((d) => d.codigo === ult.departamento)
  const tieneDisc = ult.disciplina && catalogos.disciplina.some((d) => d.codigo === ult.disciplina)
  const tieneTipo = ult.tipo_documento && catalogos.tipo_documento.some((t) => t.codigo === ult.tipo_documento)

  return {
    anio: String(new Date().getFullYear()),
    numero_proyecto: proyGen,
    subproyecto: subGen,
    departamento: tieneDepto
      ? ult.departamento!
      : (catalogos.departamento.find((d) => d.codigo === 'IN')?.codigo ?? catalogos.departamento[0]?.codigo ?? 'IN'),
    disciplina: tieneDisc
      ? ult.disciplina!
      : (catalogos.disciplina.find((d) => d.codigo === 'G')?.codigo ?? catalogos.disciplina[0]?.codigo ?? 'G'),
    tipo_documento: tieneTipo
      ? ult.tipo_documento!
      : (catalogos.tipo_documento.find((t) => t.codigo === 'DOC')?.codigo ?? catalogos.tipo_documento[0]?.codigo ?? 'DOC'),
    motivo: '',
    clave_idempotencia: nuevaClaveIdempotencia(),
  }
}

type Paso = 'datos' | 'preview' | 'exito'

export function GeneradorPage({ ir }: { ir: (ruta: string) => void }) {
  const { configOrg, recargarConfigOrg, puede } = useIdentidad()
  const { notificar } = useAvisos()

  const [catalogos, setCatalogos] = useState<CatalogosAgrupados>(CATALOGO_ORIGINAL)
  const [form, setForm] = useState<ItemGenerar>(() => crearFormularioInicial(CATALOGO_ORIGINAL))
  const [paso, setPaso] = useState<Paso>('datos')
  const [preview, setPreview] = useState<PrevisualizacionItem | null>(null)
  const [generado, setGenerado] = useState<CodigoItem | null>(null)
  const [advertencia, setAdvertencia] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [guiaProyectosAbierta, setGuiaProyectosAbierta] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    let cancelado = false
    async function cargarCatalogos() {
      try {
        const r = await catalogosApi.listarSegmentos(false, ctrl.signal)
        if (cancelado) return
        let segmentos = r.segmentos
        if (catalogoEstaVacio(segmentos) && puede('codigos:catalogos:administrar')) {
          try {
            await catalogosApi.sembrarEstandar()
            const r2 = await catalogosApi.listarSegmentos(false, ctrl.signal)
            if (!cancelado) segmentos = r2.segmentos
          } catch {
            // Fallback al catálogo original si no se pudo sembrar.
          }
        }
        const resuelto = resolverCatalogoConOriginal(segmentos)
        if (!cancelado) {
          setCatalogos(resuelto)
          setForm(crearFormularioInicial(resuelto))
        }
      } catch (e: unknown) {
        if (e instanceof Error && e.name === 'AbortError') return
        if (!cancelado) setCatalogos(CATALOGO_ORIGINAL)
      }
    }
    void cargarCatalogos()
    return () => {
      cancelado = true
      ctrl.abort()
    }
  }, [puede])

  function actualizarCampo(campo: keyof ItemGenerar, valor: string) {
    setError('')
    setForm((prev) => {
      const siguiente: ItemGenerar = {
        ...prev,
        [campo]: valor,
        clave_idempotencia: campo === 'motivo' ? prev.clave_idempotencia : nuevaClaveIdempotencia(),
      }
      if (campo === 'numero_proyecto') {
        const permitidos = catalogos.subproyecto.filter((s) => !s.proyecto_codigo || s.proyecto_codigo === valor)
        if (!permitidos.some((s) => s.codigo === prev.subproyecto)) {
          siguiente.subproyecto = encontrarCodigoGeneral(permitidos, '0')
        }
      }
      return siguiente
    })
  }

  async function solicitarVistaPrevia(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const r = await registroApi.previsualizar([form])
      const item = r.previsualizaciones[0]
      if (!item) throw new Error('No se pudo calcular la vista previa.')
      setPreview(item)
      setPaso('preview')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarYGuardar(e: FormEvent) {
    e.preventDefault()
    if (!form.motivo?.trim()) {
      setError('Indica el motivo o asunto antes de guardar.')
      return
    }
    setError('')
    setEnviando(true)
    try {
      const r = await registroApi.generar([form])
      const codigo = r.resultados[0]
      if (!codigo) throw new Error('No se recibió el código generado.')
      guardarUltimoUso(form)
      setGenerado(codigo)
      setAdvertencia(r.advertencia_correo)
      setPreview(null)
      setPaso('exito')
      notificar('Código guardado', codigo.codigo, 'ok')
      if (!configOrg?.bloqueada_por_codigos) {
        void recargarConfigOrg()
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  function reiniciarFormulario() {
    setGenerado(null)
    setPreview(null)
    setAdvertencia(null)
    setError('')
    setCopiado(false)
    setForm(crearFormularioInicial(catalogos))
    setPaso('datos')
  }

  async function copiar(codigo: string) {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado(true)
      notificar('Código copiado', codigo, 'ok')
      window.setTimeout(() => setCopiado(false), 1800)
    } catch {
      notificar('No se pudo copiar', 'Copia el código manualmente.', 'warn')
    }
  }

  const opcionesAnio: OpcionSelector[] = useMemo(
    () => obtenerAniosOriginales().map((y) => ({ valor: y, codigoCorto: y.slice(-2), texto: y })),
    [],
  )

  const aOpciones = (lista: Segmento[], marcarGeneral = false, incluirShell = false): OpcionSelector[] =>
    lista.map((s) => ({
      valor: s.codigo,
      codigoCorto: s.codigo,
      texto: s.nombre,
      detalle: incluirShell && s.codigo_shell ? `Shell: ${s.codigo_shell}` : undefined,
      esGeneral: marcarGeneral && esValorGeneral(s.codigo),
    }))

  const subproyectosDelProyecto = useMemo(
    () => catalogos.subproyecto.filter((s) => !s.proyecto_codigo || s.proyecto_codigo === form.numero_proyecto),
    [catalogos, form.numero_proyecto],
  )

  const opcionesProyecto = useMemo(() => aOpciones(catalogos.proyecto, true, true), [catalogos])
  const opcionesSubproyecto = useMemo(() => aOpciones(subproyectosDelProyecto, true), [subproyectosDelProyecto])
  const opcionesDepto = useMemo(() => aOpciones(catalogos.departamento), [catalogos])
  const opcionesDisciplina = useMemo(() => aOpciones(catalogos.disciplina), [catalogos])
  const opcionesTipo = useMemo(() => aOpciones(catalogos.tipo_documento), [catalogos])

  const nombreDe = (tipo: keyof CatalogosAgrupados, cod: string) => {
    if (tipo === 'subproyecto') {
      return (
        catalogos.subproyecto.find((s) => s.codigo === cod && s.proyecto_codigo === form.numero_proyecto)?.nombre ??
        catalogos.subproyecto.find((s) => s.codigo === cod && !s.proyecto_codigo)?.nombre ??
        cod
      )
    }
    return catalogos[tipo].find((s) => s.codigo === cod)?.nombre ?? cod
  }

  const resumenEnCurso = [
    `Año: ${form.anio}`,
    `Proyecto: ${form.numero_proyecto} (${nombreDe('proyecto', form.numero_proyecto)})`,
    `Subproyecto: ${form.subproyecto} (${nombreDe('subproyecto', form.subproyecto)})`,
    `Depto: ${nombreDe('departamento', form.departamento)}`,
    `Disciplina: ${nombreDe('disciplina', form.disciplina)}`,
    `Tipo: ${nombreDe('tipo_documento', form.tipo_documento)}`,
  ].join(' · ')

  return (
    <section className="pagina-clean gen-paso-wrap">
      <header className="cabecera-clean">
        <div>
          <h1>Generar código</h1>
          <p className="tenue">
            {paso === 'datos' &&
              'Completa los campos y genera la vista previa para verificar el código antes de guardarlo.'}
            {paso === 'preview' && 'Verifica cada segmento y escribe el motivo para confirmar y guardar.'}
            {paso === 'exito' && 'El código quedó registrado en el historial de tu organización.'}
          </p>
        </div>
      </header>

      <BannerSinSigla alIrACatalogos={() => ir('/catalogos/')} />

      {paso === 'datos' && (
        <div className="surface-clean gen-card">
          <div className="gen-hint-live" aria-live="polite" role="status">
            <span className="gen-hint-live-titulo">Selección en curso</span>
            <p className="gen-hint-live-texto">{resumenEnCurso}</p>
          </div>

          <form onSubmit={solicitarVistaPrevia} className="gen-form gen-stack">
            <div className="field">
              <span className="field-label">Año</span>
              <SelectorBuscable
                etiqueta="Año"
                valor={form.anio}
                opciones={opcionesAnio}
                buscable={false}
                alCambiar={(v) => actualizarCampo('anio', v)}
              />
              <span className="field-help">Año del proyecto o del documento.</span>
            </div>

            <div className="field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="field-label">Proyecto</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 8px', fontSize: 12 }}
                  onClick={() => setGuiaProyectosAbierta(true)}
                >
                  <HelpCircle size={13} aria-hidden="true" />
                  ¿Cuál es cuál?
                </button>
              </div>
              <SelectorBuscable
                etiqueta="Proyecto"
                valor={form.numero_proyecto}
                opciones={opcionesProyecto}
                alCambiar={(v) => actualizarCampo('numero_proyecto', v)}
              />
              <span className="field-help">Identificador del proyecto. Usa 00 para asuntos generales.</span>
            </div>

            <div className="field">
              <span className="field-label">Subproyecto</span>
              <SelectorBuscable
                etiqueta="Subproyecto"
                valor={form.subproyecto}
                opciones={opcionesSubproyecto}
                alCambiar={(v) => actualizarCampo('subproyecto', v)}
              />
              <span className="field-help">Letra o 0 cuando no aplique subproyecto.</span>
            </div>

            <div className="field">
              <span className="field-label">Departamento</span>
              <SelectorBuscable
                etiqueta="Departamento"
                valor={form.departamento}
                opciones={opcionesDepto}
                alCambiar={(v) => actualizarCampo('departamento', v)}
              />
            </div>

            <div className="field">
              <span className="field-label">Disciplina</span>
              <SelectorBuscable
                etiqueta="Disciplina"
                valor={form.disciplina}
                opciones={opcionesDisciplina}
                alCambiar={(v) => actualizarCampo('disciplina', v)}
              />
            </div>

            <div className="field">
              <span className="field-label">Tipo de documento</span>
              <SelectorBuscable
                etiqueta="Tipo de documento"
                valor={form.tipo_documento}
                opciones={opcionesTipo}
                alCambiar={(v) => actualizarCampo('tipo_documento', v)}
              />
            </div>

            {error && (
              <Aviso tono="error" className="aviso-sacudir">
                {error}
              </Aviso>
            )}

            <div className="gen-paso-acciones">
              <Boton
                type="submit"
                variante="primary"
                cargando={enviando}
                disabled={enviando || !configOrg?.configurada}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {enviando ? 'Generando vista previa…' : 'Generar vista previa'}
                <ArrowRight className="btn-flecha" aria-hidden="true" />
              </Boton>
            </div>
          </form>
        </div>
      )}

      {paso === 'preview' && preview && (
        <div className="surface-clean gen-card">
          <div className="gen-preview-head">
            <span className="gen-live-label">Vista previa</span>
            <div className="gen-preview-codigo" aria-live="polite">
              {preview.codigo_tentativo}
            </div>
            <p className="gen-live-meta">
              Calculado con el consecutivo actual. Una vez guardado, el consecutivo no se puede reutilizar.
            </p>
          </div>

          <div className="gen-form">
            <dl className="gen-resumen-lista">
              <div>
                <dt>Año</dt>
                <dd>{preview.anio}</dd>
              </div>
              <div>
                <dt>Proyecto</dt>
                <dd>
                  {preview.numero_proyecto} · {nombreDe('proyecto', preview.numero_proyecto)}
                </dd>
              </div>
              <div>
                <dt>Subproyecto</dt>
                <dd>
                  {preview.subproyecto} · {nombreDe('subproyecto', preview.subproyecto)}
                </dd>
              </div>
              <div>
                <dt>Departamento</dt>
                <dd>
                  {preview.departamento} · {nombreDe('departamento', preview.departamento)}
                </dd>
              </div>
              <div>
                <dt>Disciplina</dt>
                <dd>
                  {preview.disciplina} · {nombreDe('disciplina', preview.disciplina)}
                </dd>
              </div>
              <div>
                <dt>Tipo de documento</dt>
                <dd>
                  {preview.tipo_documento} · {nombreDe('tipo_documento', preview.tipo_documento)}
                </dd>
              </div>
            </dl>

            <form onSubmit={confirmarYGuardar} className="gen-stack">
              <label className="field">
                <span className="field-label">Motivo o asunto *</span>
                <textarea
                  rows={3}
                  value={form.motivo || ''}
                  onChange={(e) => actualizarCampo('motivo', e.target.value)}
                  placeholder="Ej.: Entrega de planos de tubería revisión B…"
                  required
                  autoFocus
                />
                <span className="field-help">Este texto quedará asociado al código en el registro y las notificaciones.</span>
              </label>

              {error && (
                <Aviso tono="error" className="aviso-sacudir">
                  {error}
                </Aviso>
              )}

              <div className="gen-footer">
                <Boton
                  type="button"
                  variante="secondary"
                  disabled={enviando}
                  onClick={() => {
                    setError('')
                    setPaso('datos')
                  }}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  Volver a editar datos
                </Boton>
                <Boton type="submit" variante="primary" cargando={enviando} disabled={enviando}>
                  <Check size={16} aria-hidden="true" />
                  {enviando ? 'Guardando…' : 'Confirmar y guardar'}
                </Boton>
              </div>
            </form>
          </div>
        </div>
      )}

      {paso === 'exito' && generado && (
        <div className="surface-clean gen-exito">
          <div className="exito-cabecera">
            <span className="exito-sello">
              <CheckCircle2 aria-hidden="true" />
            </span>
            <div>
              <h2>Código guardado</h2>
              <p className="tenue">Ya está disponible en el registro de tu organización.</p>
            </div>
          </div>

          {advertencia && <Aviso tono="warn">{advertencia}</Aviso>}

          <div className="exito-item">
            <div>
              <div className="exito-codigo">{generado.codigo}</div>
              <p className="exito-motivo">{generado.motivo}</p>
            </div>
            <Boton variante="secondary" tamano="sm" onClick={() => copiar(generado.codigo)}>
              {copiado ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copiado ? 'Copiado' : 'Copiar'}
            </Boton>
          </div>

          <div className="fila-botones" style={{ marginTop: 18 }}>
            <Boton variante="primary" onClick={reiniciarFormulario}>
              <Plus aria-hidden="true" />
              Generar otro código
            </Boton>
            <Boton
              variante="secondary"
              onClick={() => ir(`/registro/?codigo=${encodeURIComponent(generado.codigo)}`)}
            >
              <ListChecks aria-hidden="true" />
              Ver en el registro
            </Boton>
          </div>
        </div>
      )}

      <Dialogo
        abierto={guiaProyectosAbierta}
        alCerrar={() => setGuiaProyectosAbierta(false)}
        titulo="Proyectos y subproyectos activos"
        descripcion="Referencia rápida de equivalencias configuradas en Códigos para tu organización."
        acciones={
          <>
            {puede('codigos:catalogos:administrar') && (
              <Boton
                variante="secondary"
                onClick={() => {
                  setGuiaProyectosAbierta(false)
                  ir('/catalogos/')
                }}
              >
                Administrar en Catálogos
              </Boton>
            )}
            <Boton variante="primary" onClick={() => setGuiaProyectosAbierta(false)}>
              Cerrar
            </Boton>
          </>
        }
      >
        <div style={{ display: 'grid', gap: 10, maxHeight: 360, overflowY: 'auto' }}>
          {catalogos.proyecto.map((p) => {
            const hijos = catalogos.subproyecto.filter((s) => s.proyecto_codigo === p.codigo)
            return (
              <div key={p.codigo} style={{ padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="codigo-texto">{p.codigo}</span>
                  <strong>{p.nombre}</strong>
                  {p.codigo_shell && <span className="sub-etiqueta">Shell: {p.codigo_shell}</span>}
                </div>
                {hijos.length > 0 && (
                  <div className="tenue" style={{ fontSize: 12.5, marginTop: 4 }}>
                    Subproyectos: {hijos.map((h) => `${h.codigo} · ${h.nombre}`).join(' | ')}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Dialogo>
    </section>
  )
}
