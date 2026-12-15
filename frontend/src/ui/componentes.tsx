// Componentes reutilizables del sistema de diseño (docs/Cereipo_desing_system.md §8).
import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Minimize2,
  X,
} from 'lucide-react'

export type Tono = 'ok' | 'warn' | 'info' | 'danger' | 'muted' | 'module'

type BotonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'primary' | 'secondary' | 'ghost' | 'danger'
  tamano?: 'sm' | 'md' | 'lg'
  bloque?: boolean
  cargando?: boolean
  exito?: boolean
}

export function Boton({
  variante = 'primary',
  tamano = 'md',
  bloque = false,
  cargando = false,
  exito = false,
  className = '',
  children,
  ...resto
}: BotonProps) {
  const clases = [
    'btn',
    `btn-${variante}`,
    tamano !== 'md' ? `btn-${tamano}` : '',
    bloque ? 'btn-block' : '',
    cargando ? 'is-cargando' : '',
    exito ? 'is-exito' : '',
    className,
  ]
  return (
    <button className={clases.filter(Boolean).join(' ')} aria-busy={cargando || undefined} {...resto}>
      {cargando && <span className="girador" aria-hidden="true" />}
      {exito && <Check aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Etiqueta({
  tono = 'muted',
  punto = false,
  children,
}: {
  tono?: Tono
  punto?: boolean
  children: ReactNode
}) {
  return (
    <span className={`tag tag-${tono}`}>
      {punto && <span className="tag-punto" aria-hidden="true" />}
      {children}
    </span>
  )
}

type CasillaProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { children: ReactNode }

export function Casilla({ children, className = '', ...resto }: CasillaProps) {
  return (
    <label className={`casilla ${className}`}>
      <input type="checkbox" {...resto} />
      <span className="casilla-caja" aria-hidden="true">
        <Check />
      </span>
      {children}
    </label>
  )
}

const ICONO_AVISO = { info: Info, muted: Info, success: CheckCircle2, warn: AlertTriangle, error: AlertCircle }

export function Aviso({
  tono = 'info',
  accion,
  className = '',
  children,
}: {
  tono?: 'info' | 'muted' | 'success' | 'warn' | 'error'
  accion?: ReactNode
  className?: string
  children: ReactNode
}) {
  const Icono = ICONO_AVISO[tono]
  return (
    <div className={`form-status is-${tono} ${className}`} role={tono === 'error' ? 'alert' : 'status'}>
      <Icono aria-hidden="true" />
      <div className="form-status-texto">{children}</div>
      {accion}
    </div>
  )
}

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type DialogoProps = {
  abierto: boolean
  titulo: string
  descripcion?: ReactNode
  tamano?: 'md' | 'lg' | 'xl'
  alCerrar: () => void
  acciones?: ReactNode
  children?: ReactNode
}

export function Dialogo({
  abierto,
  titulo,
  descripcion,
  tamano = 'md',
  alCerrar,
  acciones,
  children,
}: DialogoProps) {
  const caja = useRef<HTMLDivElement>(null)
  const idTitulo = useId()
  const idDescripcion = useId()

  useEffect(() => {
    if (!abierto) return
    const disparador = document.activeElement as HTMLElement | null
    const primero =
      caja.current?.querySelector<HTMLElement>(`.dialogo-cuerpo :is(${ENFOCABLES})`) ??
      caja.current?.querySelector<HTMLElement>(ENFOCABLES)
    primero?.focus()
    const desplazamiento = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = desplazamiento
      disparador?.focus?.()
    }
  }, [abierto])

  if (!abierto) return null

  function teclado(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      alCerrar()
      return
    }
    if (e.key !== 'Tab' || !caja.current) return
    const enfocables = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((el) => el.offsetParent !== null)
    if (enfocables.length === 0) return
    const primero = enfocables[0]
    const ultimo = enfocables[enfocables.length - 1]
    if (e.shiftKey && document.activeElement === primero) {
      e.preventDefault()
      ultimo.focus()
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault()
      primero.focus()
    }
  }

  return createPortal(
    <div className="cz-capa dialogo-cortina" onPointerDown={(e) => e.target === e.currentTarget && alCerrar()}>
      <div
        ref={caja}
        className={`dialogo ${tamano !== 'md' ? `dialogo-${tamano}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={descripcion ? idDescripcion : undefined}
        onKeyDown={teclado}
      >
        <div className="dialogo-cabecera">
          <h2 className="dialogo-titulo" id={idTitulo}>
            {titulo}
          </h2>
          <button type="button" className="btn-icono" onClick={alCerrar} aria-label="Cerrar">
            <X aria-hidden="true" />
          </button>
        </div>
        {descripcion && (
          <p className="dialogo-texto" id={idDescripcion}>
            {descripcion}
          </p>
        )}
        {children && <div className="dialogo-cuerpo">{children}</div>}
        {acciones && <div className="dialogo-acciones">{acciones}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- §8.34 Componentes de formulario enriquecido pastel ---------- */

export function TarjetaFormulario({
  icono,
  titulo,
  subtitulo,
  estado,
  pie,
  embebida = false,
  className = '',
  children,
}: {
  icono?: ReactNode
  titulo: string
  subtitulo?: ReactNode
  estado?: ReactNode
  pie?: ReactNode
  embebida?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`form-card-pastel ${embebida ? 'es-embebida' : ''} ${className}`.trim()}>
      <div className="form-card-pastel-head">
        <div className="form-card-pastel-head-izq">
          {icono && (
            <span className="icon-badge-mod" aria-hidden="true">
              {icono}
            </span>
          )}
          <div>
            <h2 className="form-card-pastel-titulo">{titulo}</h2>
            {subtitulo && <p className="form-card-pastel-sub">{subtitulo}</p>}
          </div>
        </div>
        {estado && <div>{estado}</div>}
      </div>
      <div className="form-card-pastel-body">{children}</div>
      {pie && <div className="form-card-pastel-pie">{pie}</div>}
    </div>
  )
}

type CampoEnriquecidoProps = InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: ReactNode
  icono?: ReactNode
  pista?: ReactNode
  sufijo?: ReactNode
  contadorMax?: number
  monoespaciado?: boolean
  ayuda?: ReactNode
  error?: string
}

export function CampoEnriquecido({
  etiqueta,
  icono,
  pista,
  sufijo,
  contadorMax,
  monoespaciado = false,
  ayuda,
  error,
  disabled,
  value,
  className = '',
  ...resto
}: CampoEnriquecidoProps) {
  const idCampo = useId()
  const idDesc = useId()
  const longitud = typeof value === 'string' ? value.length : 0
  const chipDerecho = sufijo ?? (contadorMax ? `${longitud}/${contadorMax}` : null)

  return (
    <label className={`field-rich ${className}`.trim()} htmlFor={idCampo}>
      <span className="field-rich-top">
        <span className="field-rich-label">{etiqueta}</span>
        {pista && <span className="field-rich-pista">{pista}</span>}
      </span>
      <span
        className={[
          'field-rich-box',
          disabled ? 'is-disabled' : '',
          error ? 'is-invalido' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {icono && (
          <span className="field-rich-icono" aria-hidden="true">
            {icono}
          </span>
        )}
        <input
          id={idCampo}
          value={value}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || ayuda ? idDesc : undefined}
          className={`field-rich-input ${monoespaciado ? 'es-mono' : ''}`.trim()}
          {...resto}
        />
        {chipDerecho !== null && <span className="field-rich-sufijo">{chipDerecho}</span>}
      </span>
      {error ? (
        <span id={idDesc} className="field-rich-error">
          {error}
        </span>
      ) : (
        ayuda && (
          <span id={idDesc} className="field-rich-ayuda">
            {ayuda}
          </span>
        )
      )}
    </label>
  )
}

export function Conmutador({
  checked,
  onChange,
  titulo,
  descripcion,
  icono,
  disabled = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  titulo: string
  descripcion?: string
  icono?: ReactNode
  disabled?: boolean
}) {
  return (
    <div
      role="switch"
      aria-checked={checked}
      tabIndex={disabled ? -1 : 0}
      className={`switch-card ${checked ? 'is-on' : ''} ${disabled ? 'is-disabled' : ''}`.trim()}
      onClick={() => {
        if (!disabled) onChange(!checked)
      }}
      onKeyDown={(e) => {
        if (!disabled && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault()
          onChange(!checked)
        }
      }}
    >
      <div className="switch-card-izq">
        {icono && (
          <span className="switch-card-icono" aria-hidden="true">
            {icono}
          </span>
        )}
        <div>
          <div className="switch-card-titulo">{titulo}</div>
          {descripcion && <div className="switch-card-desc">{descripcion}</div>}
        </div>
      </div>
      <span className="switch-pill" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </div>
  )
}

/* ---------- §8.33 Escenario interactivo de zoom por segmento ---------- */

export type SegmentoVisor = {
  id: string
  valor: string
  etiqueta: string
  tituloZoom?: string
  descripcionZoom?: string
  insigniaZoom?: ReactNode
  esAuto?: boolean
  notaAuto?: string
  grupo?: string
}

export function VisorZoomSegmentos({
  segmentos,
  activoId,
  alSeleccionar,
  kicker = 'Estructura viva de 8 segmentos',
  accionExtra,
  panelDerecho,
}: {
  segmentos: SegmentoVisor[]
  activoId: string | null
  alSeleccionar: (id: string | null) => void
  kicker?: string
  accionExtra?: ReactNode
  panelDerecho?: ReactNode
}) {
  const [notaAuto, setNotaAuto] = useState('')

  const configurables = segmentos.filter((s) => !s.esAuto)
  const segActivo = activoId ? segmentos.find((s) => s.id === activoId) ?? null : null
  const grupoActivo = segActivo?.grupo ?? segActivo?.id ?? null

  const piezasEnFoco = grupoActivo
    ? segmentos.filter((s) => (s.grupo ?? s.id) === grupoActivo)
    : []

  // Navegación entre grupos configurables únicos
  const gruposUnicos: string[] = []
  for (const s of configurables) {
    const g = s.grupo ?? s.id
    if (!gruposUnicos.includes(g)) gruposUnicos.push(g)
  }
  const idxGrupo = grupoActivo ? gruposUnicos.indexOf(grupoActivo) : -1

  function irAGrupo(nuevoIdx: number) {
    const g = gruposUnicos[nuevoIdx]
    if (!g) return
    const primero = configurables.find((s) => (s.grupo ?? s.id) === g)
    if (primero) {
      setNotaAuto('')
      alSeleccionar(primero.id)
    }
  }

  if (!segActivo) {
    return (
      <div className="stage-zoom">
        <div className="stage-zoom-panoramica">
          <div className="stage-zoom-bar">
            <span className="stage-zoom-kicker">
              <span className="stage-zoom-dot" aria-hidden="true" />
              {kicker}
            </span>
            {accionExtra}
          </div>

          <div className="stage-tira" role="group" aria-label="Segmentos del código">
            {segmentos.map((s, idx) => (
              <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {idx > 0 && <span className="stage-sep">-</span>}
                <button
                  type="button"
                  className={`stage-seg ${s.esAuto ? 'is-auto' : ''}`}
                  onClick={() => {
                    if (s.esAuto) {
                      setNotaAuto(s.notaAuto || 'Segmento calculado automáticamente por el motor.')
                    } else {
                      setNotaAuto('')
                      alSeleccionar(s.id)
                    }
                  }}
                >
                  <span className="stage-seg-valor">{s.valor}</span>
                  <span className="stage-seg-etiqueta">{s.etiqueta}</span>
                </button>
              </div>
            ))}
          </div>

          {notaAuto && <Aviso tono="info">{notaAuto}</Aviso>}
        </div>
      </div>
    )
  }

  const clavePulso = piezasEnFoco.map((p) => `${p.id}:${p.valor}`).join('|')

  return (
    <div className="stage-zoom is-zoom">
      <div className="stage-zoom-split">
        {/* Izquierda: Escaparate en zoom del segmento seleccionado */}
        <div className="stage-spotlight" key={grupoActivo ?? 'foco'}>
          <div className="stage-spotlight-nav">
            <button
              type="button"
              className="stage-back-btn"
              onClick={() => {
                setNotaAuto('')
                alSeleccionar(null)
              }}
            >
              <Minimize2 size={14} aria-hidden="true" />
              Alejar al código completo
            </button>

            <div className="stage-arrows">
              <button
                type="button"
                className="stage-arrow-btn"
                disabled={idxGrupo <= 0}
                onClick={() => irAGrupo(idxGrupo - 1)}
                aria-label="Segmento anterior"
                title="Segmento anterior"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="stage-arrow-btn"
                disabled={idxGrupo < 0 || idxGrupo >= gruposUnicos.length - 1}
                onClick={() => irAGrupo(idxGrupo + 1)}
                aria-label="Siguiente segmento"
                title="Siguiente segmento"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="stage-hero-center">
            {segActivo.insigniaZoom && <div>{segActivo.insigniaZoom}</div>}

            <div className="stage-hero-piezas" key={clavePulso}>
              {piezasEnFoco.map((pieza, idx) => (
                <div key={pieza.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  {idx > 0 && <span className="stage-sep" style={{ fontSize: 24 }}>-</span>}
                  <div className="stage-hero-chip">
                    <span className="stage-hero-valor">{pieza.valor}</span>
                    <span className="stage-hero-lbl">{pieza.etiqueta}</span>
                  </div>
                </div>
              ))}
            </div>

            {segActivo.tituloZoom && <h3 className="stage-hero-titulo">{segActivo.tituloZoom}</h3>}
            {segActivo.descripcionZoom && <p className="stage-hero-desc">{segActivo.descripcionZoom}</p>}
          </div>

          <div>
            <div className="stage-minimapa" aria-label="Mini-mapa del código completo">
              {segmentos.map((s, idx) => {
                const esFoco = (s.grupo ?? s.id) === grupoActivo
                return (
                  <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    {idx > 0 && <span className="stage-mini-sep">-</span>}
                    <button
                      type="button"
                      className={`stage-mini-seg ${esFoco ? 'is-activo' : ''} ${s.esAuto ? 'is-auto' : ''}`}
                      onClick={() => {
                        if (!s.esAuto) alSeleccionar(s.id)
                      }}
                      title={s.esAuto ? s.notaAuto : `Ir a ${s.etiqueta}`}
                    >
                      {s.valor}
                    </button>
                  </span>
                )
              })}
            </div>
          </div>
        </div>

        {/* Derecha: Formulario compacto del segmento */}
        <div className="stage-form-slot" key={`panel-${grupoActivo ?? 'foco'}`}>
          {panelDerecho}
        </div>
      </div>
    </div>
  )
}
