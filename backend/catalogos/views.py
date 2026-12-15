"""Vistas REST de `catalogos` (sigla única de la organización, segmentos y reversión 5.2b)."""

from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from cereipo_sso.historial import historial_de, serializar_historial
from core.exceptions import ErrorNegocio
from integracion.models import MaestroShellCache
from integracion.permissions import (
    TieneIdentidad,
    requiere_permiso,
    requiere_permiso_o_admin,
    tiene_permiso_o_admin,
)

from .models import CatalogoSegmento
from .serializers import (
    AsignarProyectoShellSerializer,
    ConfiguracionOrganizacionSerializer,
    ExcluirProyectoShellSerializer,
    LoteSegmentosSerializer,
    ReasignarNumeroProyectoSerializer,
    RestablecerPlantillaSerializer,
    SegmentoActualizarSerializer,
    SegmentoCrearSerializer,
)
from .services import (
    actualizacion_masiva_segmentos,
    asignar_proyecto_shell,
    asignar_proyectos_shell_pendientes,
    catalogo_agrupado,
    crear_o_actualizar_segmento,
    eliminar_segmento,
    excluir_proyecto_shell,
    guardar_configuracion,
    listar_historial_segmentos,
    listar_instantaneas,
    listar_proyectos_shell_excluidos,
    obtener_configuracion,
    reasignar_numero_proyecto,
    restablecer_plantilla_estandar,
    restaurar_instantanea,
    revertir_cambio_segmento,
    sembrar_catalogos_estandar,
    serializar_segmento,
)


def _puede_leer_catalogos(identidad) -> bool:
    return any(
        tiene_permiso_o_admin(identidad, slug)
        for slug in ("codigos:registro:ver", "codigos:codigos:generar", "codigos:catalogos:administrar")
    )


@api_view(["GET", "PUT"])
@permission_classes([TieneIdentidad])
def configuracion_organizacion(request):
    identidad = request.cereipo
    if request.method == "GET":
        if not _puede_leer_catalogos(identidad):
            return Response({"error": "sin-acceso", "mensaje": "No tienes permiso para consultar catálogos."}, status=403)
        config = obtener_configuracion()
        if config is None:
            return Response({"configurada": False, "sigla": "", "correo_notificacion": "", "notificar_por_correo": False, "bloqueada_por_codigos": False})
        return Response(
            {
                "configurada": True,
                "sigla": config.sigla,
                "correo_notificacion": config.correo_notificacion,
                "notificar_por_correo": config.notificar_por_correo,
                "bloqueada_por_codigos": config.bloqueada_por_codigos,
            }
        )

    if not tiene_permiso_o_admin(identidad, "codigos:catalogos:administrar"):
        return Response({"error": "sin-acceso", "mensaje": "Requiere permiso codigos:catalogos:administrar."}, status=403)
    serializer = ConfiguracionOrganizacionSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    config = guardar_configuracion(
        sigla=d["sigla"],
        correo_notificacion=d["correo_notificacion"],
        notificar_por_correo=d["notificar_por_correo"],
        actor_persona_id=identidad.persona_id,
        actor_nombre=identidad.nombre,
        motivo=d["motivo"],
    )
    return Response(
        {
            "configurada": True,
            "sigla": config.sigla,
            "correo_notificacion": config.correo_notificacion,
            "notificar_por_correo": config.notificar_por_correo,
            "bloqueada_por_codigos": config.bloqueada_por_codigos,
        }
    )


@api_view(["GET"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:registro:ver")])
def historial_configuracion(request):
    config = obtener_configuracion()
    if config is None:
        return Response({"resultados": []})
    return Response({"resultados": serializar_historial(historial_de(objeto=config))})


@api_view(["GET", "POST"])
@permission_classes([TieneIdentidad])
def segmentos(request):
    identidad = request.cereipo
    if request.method == "GET":
        if not _puede_leer_catalogos(identidad):
            return Response({"error": "sin-acceso", "mensaje": "No tienes permiso para consultar catálogos."}, status=403)
        solo_activos = request.GET.get("incluir_inactivos") != "1"
        datos = catalogo_agrupado(solo_activos=solo_activos)
        tipo = request.GET.get("tipo", "").strip()
        if tipo:
            if tipo not in datos:
                raise ErrorNegocio(f"Tipo inválido: {tipo!r}.", "tipo-segmento-invalido", 400)
            return Response({"tipo": tipo, "elementos": datos[tipo]})
        return Response({"segmentos": datos})

    if not tiene_permiso_o_admin(identidad, "codigos:catalogos:administrar"):
        return Response({"error": "sin-acceso", "mensaje": "Requiere permiso codigos:catalogos:administrar."}, status=403)
    serializer = SegmentoCrearSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    seg = crear_o_actualizar_segmento(
        tipo=d["tipo"],
        proyecto_codigo=d["proyecto_codigo"],
        codigo=d["codigo"],
        nombre=d["nombre"],
        codigo_shell=d["codigo_shell"],
        orden=d["orden"],
        activo=d["activo"],
        actor_persona_id=identidad.persona_id,
        actor_nombre=identidad.nombre,
        motivo=d["motivo"],
    )
    return Response(serializar_segmento(seg), status=status.HTTP_201_CREATED)


@api_view(["PATCH", "DELETE"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def segmento_detalle(request, segmento_id: int):
    if request.method == "DELETE":
        motivo = ""
        if isinstance(request.data, dict):
            motivo = str(request.data.get("motivo") or "").strip()
        resumen = eliminar_segmento(
            segmento_id=segmento_id,
            actor_persona_id=request.cereipo.persona_id,
            actor_nombre=request.cereipo.nombre,
            motivo=motivo,
        )
        return Response(resumen)

    seg = get_object_or_404(CatalogoSegmento, pk=segmento_id)
    serializer = SegmentoActualizarSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    actualizado = crear_o_actualizar_segmento(
        tipo=seg.tipo,
        proyecto_codigo=seg.proyecto_codigo,
        codigo=seg.codigo,
        nombre=d.get("nombre", seg.nombre),
        codigo_shell=d.get("codigo_shell", seg.codigo_shell),
        orden=d.get("orden", seg.orden),
        activo=d.get("activo", seg.activo),
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
        motivo=d.get("motivo", ""),
    )
    return Response(serializar_segmento(actualizado))


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def reasignar_segmento_proyecto(request, segmento_id: int):
    serializer = ReasignarNumeroProyectoSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    actualizado = reasignar_numero_proyecto(
        segmento_id=segmento_id,
        nuevo_codigo=d["nuevo_codigo"],
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
        motivo=d["motivo"],
    )
    return Response(serializar_segmento(actualizado))


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def asignar_proyecto_shell_vista(request):
    serializer = AsignarProyectoShellSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    if d["asignar_todos"]:
        proyectos = d["proyectos"]
        if not proyectos:
            proyectos = [
                {
                    "codigo": str((m.datos or {}).get("codigo") or m.clave).strip(),
                    "nombre": str((m.datos or {}).get("nombre") or (m.datos or {}).get("codigo") or m.clave).strip(),
                }
                for m in MaestroShellCache.objects.filter(
                    entidad=MaestroShellCache.Entidad.PROYECTOS,
                    activo=True,
                )
            ]
        resumen = asignar_proyectos_shell_pendientes(
            proyectos=proyectos,
            actor_persona_id=request.cereipo.persona_id,
            actor_nombre=request.cereipo.nombre,
        )
        return Response(resumen)

    seg = asignar_proyecto_shell(
        codigo_shell=d["codigo_shell"],
        nombre=d["nombre"],
        numero_proyecto=d["numero_proyecto"],
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
        motivo=d["motivo"],
    )
    return Response({"segmento": serializar_segmento(seg)}, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([TieneIdentidad])
def proyectos_shell_excluidos_vista(request):
    if not _puede_leer_catalogos(request.cereipo):
        return Response({"error": "sin-acceso", "mensaje": "No tienes permiso para consultar catálogos."}, status=403)
    return Response({"resultados": listar_proyectos_shell_excluidos()})


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def excluir_proyecto_shell_vista(request):
    serializer = ExcluirProyectoShellSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    res = excluir_proyecto_shell(
        codigo_shell=d["codigo_shell"],
        nombre_shell=d["nombre_shell"],
        excluir=d["excluir"],
        motivo=d["motivo"],
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
    )
    return Response(res)


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def sembrar_estandar(request):
    resumen = sembrar_catalogos_estandar(
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
    )
    return Response(resumen)


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def restablecer_plantilla(request):
    serializer = RestablecerPlantillaSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    resumen = restablecer_plantilla_estandar(
        tipo=d["tipo"],
        desactivar_personalizados=d["desactivar_personalizados"],
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
        motivo=d["motivo"],
    )
    return Response(resumen)


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def lote_segmentos(request):
    serializer = LoteSegmentosSerializer(data=request.data)
    if not serializer.is_valid():
        raise ErrorNegocio("Datos inválidos.", "datos-invalidos", 400, extra={"detalles": serializer.errors})
    d = serializer.validated_data
    resumen = actualizacion_masiva_segmentos(
        tipo=d["tipo"],
        accion=d["accion"],
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
        motivo=d["motivo"],
    )
    return Response(resumen)


@api_view(["GET"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def historial_segmentos(request):
    tipo = request.GET.get("tipo", "").strip()
    resultados = listar_historial_segmentos(tipo=tipo)
    return Response({"resultados": resultados})


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def revertir_segmento(request, historial_id: int):
    res = revertir_cambio_segmento(
        historial_id,
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
    )
    return Response(res)


@api_view(["GET"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def instantaneas(request):
    return Response({"resultados": listar_instantaneas()})


@api_view(["POST"])
@permission_classes([TieneIdentidad, requiere_permiso_o_admin("codigos:catalogos:administrar")])
def restaurar_instantanea_vista(request, instantanea_id: int):
    res = restaurar_instantanea(
        instantanea_id,
        actor_persona_id=request.cereipo.persona_id,
        actor_nombre=request.cereipo.nombre,
    )
    return Response(res)
