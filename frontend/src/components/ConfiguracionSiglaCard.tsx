import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Bell, Database, Hash, Lock, Mail, Minimize2, Save, Sparkles } from 'lucide-react'
import { useAvisos } from '../context/AvisosContext'
import { useIdentidad } from '../context/IdentidadContext'
import { catalogosApi } from '../services/catalogos'
import { Aviso, Boton, CampoEnriquecido, Conmutador, Etiqueta, TarjetaFormulario } from '../ui/componentes'

type ConfiguracionSiglaCardProps = {
  alAbrirAyuda?: () => void
  alSembrarCatalogos?: () => void
  alCambiarSigla?: (sigla: string) => void
  alContinuar?: () => void
  alCerrar?: () => void
  embebida?: boolean
}

export function ConfiguracionSiglaCard({
  alSembrarCatalogos,
  alCambiarSigla,
  alContinuar,
  alCerrar,
  embebida = false,
}: ConfiguracionSiglaCardProps) {
  const { identidad, configOrg, recargarConfigOrg, puede } = useIdentidad()
  const { notificar } = useAvisos()
  const [sigla, setSigla] = useState('')
  const [correo, setCorreo] = useState('')
  const [notificarCorreo, setNotificarCorreo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [sembrando, setSembrando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (configOrg) {
      setSigla(configOrg.sigla)
      setCorreo(configOrg.correo_notificacion)
      setNotificarCorreo(configOrg.notificar_por_correo)
      alCambiarSigla?.(configOrg.sigla)
    }
  }, [configOrg, alCambiarSigla])

  const esAdminOrg = identidad.tipo === 'listo' && identidad.yo.es_admin_organizacion
  const puedeAdministrar = puede('codigos:catalogos:administrar') || esAdminOrg
  const bloqueada = Boolean(configOrg?.bloqueada_por_codigos)
  const anioCorto = String(new Date().getFullYear()).slice(-2)
  const siglaVista = sigla.trim().toUpperCase() || 'SIGLA'

  async function guardar(continuarDespues = false) {
    setError('')
    setEnviando(true)
    try {
      await catalogosApi.guardarConfigOrg({
        sigla: sigla.trim().toUpperCase(),
        correo_notificacion: correo.trim(),
        notificar_por_correo: notificarCorreo,
      })
      await recargarConfigOrg()
      notificar('Configuración guardada', `Sigla de la organización: ${sigla.trim().toUpperCase()}`, 'ok')
      if (continuarDespues) {
        alContinuar?.()
      } else {
        alCerrar?.()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setEnviando(false)
    }
  }

  async function sembrar() {
    setError('')
    setSembrando(true)
    try {
      const r = await catalogosApi.sembrarEstandar()
      notificar('Catálogo original cargado', `${r.creados} elementos agregados (${r.total} en total).`, 'ok')
      alSembrarCatalogos?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSembrando(false)
    }
  }

  const etiquetaEstado = bloqueada ? (
    <Etiqueta tono="muted" punto>
      Bloqueada en uso
    </Etiqueta>
  ) : configOrg?.configurada ? (
    <Etiqueta tono="ok" punto>
      Configurada
    </Etiqueta>
  ) : (
    <Etiqueta tono="warn" punto>
      Pendiente
    </Etiqueta>
  )

  return (
    <TarjetaFormulario
      embebida={embebida}
      icono={<Sparkles size={18} />}
      titulo="Sigla y notificaciones"
      subtitulo="Define el prefijo fijo de tu organización y los avisos de emisión manual."
      estado={etiquetaEstado}
    >
      {!embebida && (
        <div className="sigla-preview-band">
          <span className="sigla-preview-lbl">
            <Sparkles size={14} aria-hidden="true" />
            Vista previa del prefijo:
          </span>
          <span className="sigla-preview-code">
            <mark>{siglaVista}</mark>-{anioCorto}-00-0-IN-G-DOC-001
          </span>
        </div>
      )}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void guardar(false)
        }}
        className="form-col-compacta"
      >
        <div className="rejilla-campos-compacta">
          <CampoEnriquecido
            type="text"
            etiqueta="Sigla de organización"
            pista={bloqueada ? 'Inmutable' : '2–10 caracteres'}
            icono={bloqueada ? <Lock size={15} /> : <Hash size={15} />}
            contadorMax={10}
            monoespaciado
            value={sigla}
            onChange={(e) => {
              const limpia = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
              setSigla(limpia)
              alCambiarSigla?.(limpia)
            }}
            disabled={!puedeAdministrar || bloqueada}
            placeholder="Ej. PAL, CER, ING"
            maxLength={10}
            required
            ayuda={
              bloqueada
                ? `La sigla ${configOrg?.sigla ?? ''} ya tiene códigos emitidos.`
                : 'Se bloquea automáticamente tras emitir el primer código.'
            }
          />

          <CampoEnriquecido
            type="email"
            etiqueta="Correo de notificación"
            pista="Opcional"
            icono={<Mail size={15} />}
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            disabled={!puedeAdministrar}
            placeholder="control@organizacion.com"
            ayuda="Buzón que recibe constancia de nuevas emisiones."
          />
        </div>

        <Conmutador
          checked={notificarCorreo}
          disabled={!puedeAdministrar}
          onChange={setNotificarCorreo}
          icono={<Bell size={16} />}
          titulo="Enviar aviso por correo al confirmar códigos manuales"
          descripcion="Incluye el desglose de proyecto, subproyecto, disciplina y responsable."
        />

        {error && <Aviso tono="error">{error}</Aviso>}

        {puedeAdministrar && (
          <div className="form-acciones-pastel">
            <div className="fila-botones">
              <Boton type="submit" variante="primary" tamano="sm" cargando={enviando} disabled={enviando}>
                <Save size={14} aria-hidden="true" />
                {enviando ? 'Guardando…' : 'Guardar'}
              </Boton>
              {alContinuar && (
                <Boton
                  type="button"
                  variante="secondary"
                  tamano="sm"
                  cargando={enviando}
                  disabled={enviando}
                  onClick={() => void guardar(true)}
                >
                  Guardar y configurar Proyectos
                  <ArrowRight className="btn-flecha" size={14} aria-hidden="true" />
                </Boton>
              )}
            </div>

            <div className="fila-botones">
              <Boton
                type="button"
                variante="ghost"
                tamano="sm"
                cargando={sembrando}
                disabled={sembrando}
                onClick={sembrar}
              >
                <Database size={14} aria-hidden="true" />
                {sembrando ? 'Cargando…' : 'Catálogo base'}
              </Boton>
              {alCerrar && !embebida && (
                <Boton type="button" variante="ghost" tamano="sm" disabled={enviando} onClick={alCerrar}>
                  <Minimize2 size={14} aria-hidden="true" />
                  Alejar vista
                </Boton>
              )}
            </div>
          </div>
        )}
      </form>
    </TarjetaFormulario>
  )
}
