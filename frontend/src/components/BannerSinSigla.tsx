import { ArrowRight } from 'lucide-react'
import { useIdentidad } from '../context/IdentidadContext'
import { Aviso, Boton } from '../ui/componentes'

export function BannerSinSigla({ alIrACatalogos }: { alIrACatalogos: () => void }) {
  const { identidad, configOrg, puede } = useIdentidad()
  if (!configOrg || configOrg.configurada) return null
  const puedeConfigurar =
    puede('codigos:catalogos:administrar') ||
    (identidad.tipo === 'listo' && identidad.yo.es_admin_organizacion)

  return (
    <Aviso
      tono="warn"
      className="rev"
      accion={
        puedeConfigurar ? (
          <Boton variante="primary" tamano="sm" onClick={alIrACatalogos}>
            Configurar sigla
            <ArrowRight className="btn-flecha" aria-hidden="true" />
          </Boton>
        ) : undefined
      }
    >
      <strong>Falta configurar la sigla inicial de esta organización.</strong>
      <div style={{ marginTop: 2 }}>
        Todos los códigos de documentos y planos inician con la sigla fija de tu organización activa.
      </div>
    </Aviso>
  )
}
