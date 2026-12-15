"""Gestión, plantilla, personalización y reversión de catálogos de segmentos (tareas 5.2, 5.2b)."""

from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils.timezone import now

from cereipo_sso.historial import (
    calcular_cambios,
    capturar_estado,
    historial_de,
    registrar_cambio,
    serializar_historial,
)
from cereipo_sso.models import RegistroHistorial
from cereipo_sso.organizacion import organizacion_actual
from core.exceptions import ErrorNegocio
from core.validators import normalizar_codigo_segmento, validar_anio

from catalogos.models import CatalogoSegmento, InstantaneaCatalogo, ProyectoShellExcluido
from .publicacion import construir_snapshot_catalogos, publicar_snapshot_catalogos
from .semillas import (
    DEPARTAMENTOS_ESTANDAR,
    DISCIPLINAS_ESTANDAR,
    PROYECTOS_ESTANDAR,
    SUBPROYECTOS_ESTANDAR,
    TIPOS_DOCUMENTO_ESTANDAR,
)

ESTANDARES_POR_TIPO: dict[str, list[tuple]] = {
    CatalogoSegmento.Tipo.PROYECTO: PROYECTOS_ESTANDAR,
    CatalogoSegmento.Tipo.SUBPROYECTO: SUBPROYECTOS_ESTANDAR,
    CatalogoSegmento.Tipo.DEPARTAMENTO: DEPARTAMENTOS_ESTANDAR,
    CatalogoSegmento.Tipo.DISCIPLINA: DISCIPLINAS_ESTANDAR,
    CatalogoSegmento.Tipo.TIPO_DOCUMENTO: TIPOS_DOCUMENTO_ESTANDAR,
}

CAMPOS_SEGMENTO = ["nombre", "codigo_shell", "proyecto_codigo", "orden", "activo"]
ETIQUETAS_CAMPOS = {
    "nombre": "Nombre",
    "codigo_shell": "Código Shell",
    "proyecto_codigo": "Proyecto padre",
    "orden": "Orden",
    "activo": "Activo",
}


def serializar_segmento(seg: CatalogoSegmento) -> dict:
    return {
        "id": seg.pk,
        "tipo": seg.tipo,
        "proyecto_codigo": seg.proyecto_codigo,
        "codigo": seg.codigo,
        "nombre": seg.nombre,
        "codigo_shell": seg.codigo_shell,
        "orden": seg.orden,
        "activo": seg.activo,
        "bloqueado_por_codigos": seg.bloqueado_por_codigos,
    }


def _normalizar_proyecto_padre(tipo: str, proyecto_codigo: str) -> str:
    crudo = (proyecto_codigo or "").strip().upper()
    if not crudo:
        return ""
    if tipo != CatalogoSegmento.Tipo.SUBPROYECTO:
        raise ErrorNegocio(
            "Solo los subproyectos pueden asociarse a un número de proyecto.",
            "datos-invalidos",
            400,
        )
    return normalizar_codigo_segmento(crudo, "numero_proyecto")


def _validar_numero_proyecto_2_digitos(codigo: str) -> str:
    cod = normalizar_codigo_segmento(codigo, "numero_proyecto")
    if len(cod) != 2 or not cod.isdigit():
        raise ErrorNegocio(
            "El número de proyecto (NN) debe tener exactamente 2 dígitos (00 a 99).",
            "segmento-invalido",
            400,
        )
    return cod


def _publicar_al_confirmar(org_id: str) -> None:
    snapshot = construir_snapshot_catalogos(org_id)
    transaction.on_commit(lambda: publicar_snapshot_catalogos(org_id, snapshot))


def _crear_instantanea(
    *,
    org_id: str,
    descripcion: str,
    tipo_alcance: str = "",
    actor_persona_id: str = "",
    actor_nombre: str = "",
) -> InstantaneaCatalogo:
    qs = CatalogoSegmento.objects.all()
    if tipo_alcance:
        qs = qs.filter(tipo=tipo_alcance)
    datos = [
        {
            "tipo": s.tipo,
            "proyecto_codigo": s.proyecto_codigo,
            "codigo": s.codigo,
            "nombre": s.nombre,
            "codigo_shell": s.codigo_shell,
            "orden": s.orden,
            "activo": s.activo,
        }
        for s in qs.order_by("tipo", "proyecto_codigo", "orden", "codigo")
    ]
    return InstantaneaCatalogo.objects.create(
        organizacion_id=org_id,
        descripcion=descripcion[:200],
        tipo_alcance=tipo_alcance[:20],
        datos=datos,
        actor_persona_id=str(actor_persona_id or "")[:64],
        actor_nombre=(actor_nombre or "")[:200],
    )


def listar_segmentos(*, tipo: str | None = None, solo_activos: bool = True) -> list[CatalogoSegmento]:
    qs = CatalogoSegmento.objects.all()
    if tipo:
        qs = qs.filter(tipo=tipo)
    if solo_activos:
        qs = qs.filter(activo=True)
    return list(qs)


def catalogo_agrupado(*, solo_activos: bool = True) -> dict[str, list[dict]]:
    agrupado: dict[str, list[dict]] = {t: [] for t, _ in CatalogoSegmento.Tipo.choices}
    for seg in listar_segmentos(solo_activos=solo_activos):
        agrupado[seg.tipo].append(serializar_segmento(seg))
    return agrupado


@transaction.atomic
def crear_o_actualizar_segmento(
    *,
    tipo: str,
    codigo: str,
    nombre: str,
    proyecto_codigo: str = "",
    codigo_shell: str = "",
    orden: int = 0,
    activo: bool = True,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> CatalogoSegmento:
    if tipo not in CatalogoSegmento.Tipo.values:
        raise ErrorNegocio(f"Tipo de segmento desconocido: {tipo!r}.", "tipo-segmento-invalido", 400)
    cod = normalizar_codigo_segmento(codigo, tipo)
    proy_padre = _normalizar_proyecto_padre(tipo, proyecto_codigo)
    nom = (nombre or "").strip()
    if not nom:
        raise ErrorNegocio("El nombre del elemento de catálogo es obligatorio.", "datos-invalidos", 400)

    org_id = organizacion_actual()
    cod_shell_limpio = (codigo_shell or "").strip().upper()[:40]
    if tipo == CatalogoSegmento.Tipo.PROYECTO and cod_shell_limpio and bool(activo):
        ocupado = (
            CatalogoSegmento.objects.filter(
                tipo=CatalogoSegmento.Tipo.PROYECTO,
                activo=True,
                codigo_shell__iexact=cod_shell_limpio,
            )
            .exclude(codigo=cod)
            .first()
        )
        if ocupado is not None:
            raise ErrorNegocio(
                f"El proyecto del Shell «{cod_shell_limpio}» ya está vinculado al número de proyecto «{ocupado.codigo}».",
                "proyecto-shell-ya-vinculado",
                409,
            )

    existente = (
        CatalogoSegmento.objects.select_for_update()
        .filter(tipo=tipo, proyecto_codigo=proy_padre, codigo=cod)
        .first()
    )
    if existente is not None:
        antes = capturar_estado(existente, CAMPOS_SEGMENTO)
        existente.nombre = nom[:120]
        existente.codigo_shell = cod_shell_limpio
        existente.orden = int(orden or 0)
        existente.activo = bool(activo)
        existente.save()
        seg = existente
        accion = "editado"
    else:
        antes = None
        try:
            with transaction.atomic():
                seg = CatalogoSegmento.objects.create(
                    tipo=tipo,
                    proyecto_codigo=proy_padre,
                    codigo=cod,
                    nombre=nom[:120],
                    codigo_shell=cod_shell_limpio,
                    orden=int(orden or 0),
                    activo=bool(activo),
                )
            accion = "creado"
        except IntegrityError:
            existente = CatalogoSegmento.objects.select_for_update().get(
                tipo=tipo, proyecto_codigo=proy_padre, codigo=cod
            )
            antes = capturar_estado(existente, CAMPOS_SEGMENTO)
            existente.nombre = nom[:120]
            existente.codigo_shell = cod_shell_limpio
            existente.orden = int(orden or 0)
            existente.activo = bool(activo)
            existente.save()
            seg = existente
            accion = "editado"

    if tipo == CatalogoSegmento.Tipo.PROYECTO and cod_shell_limpio and bool(activo):
        ProyectoShellExcluido.objects.filter(codigo_shell__iexact=cod_shell_limpio).delete()

    despues = capturar_estado(seg, CAMPOS_SEGMENTO)
    cambios = calcular_cambios(antes or {}, despues, etiquetas=ETIQUETAS_CAMPOS)
    if accion == "creado" or cambios:
        registrar_cambio(
            objeto=seg,
            accion=accion,
            proyecto=seg.tipo,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            cambios=cambios,
            motivo=motivo,
        )
    _publicar_al_confirmar(org_id)
    return seg


@transaction.atomic
def sembrar_catalogos_estandar(*, actor_persona_id: str = "", actor_nombre: str = "") -> dict[str, int]:
    """Siembra los catálogos estándar de la metodología en la organización activa sin pisar existentes."""
    org_id = organizacion_actual()
    if not org_id or org_id == "*":
        raise ErrorNegocio("No hay una organización activa.", "sin-organizacion", 400)

    existentes = set(CatalogoSegmento.objects.values_list("tipo", "proyecto_codigo", "codigo"))
    por_crear: list[CatalogoSegmento] = []

    def _agregar(tipo: str, items: list[tuple]):
        for idx, item in enumerate(items, start=1):
            cod = item[0]
            nom = item[1]
            shell = item[2] if len(item) > 2 else ""
            if (tipo, "", cod) not in existentes:
                por_crear.append(
                    CatalogoSegmento(
                        organizacion_id=org_id,
                        tipo=tipo,
                        proyecto_codigo="",
                        codigo=cod,
                        nombre=nom,
                        codigo_shell=shell,
                        orden=idx,
                        activo=True,
                    )
                )
                existentes.add((tipo, "", cod))

    for tipo, items in ESTANDARES_POR_TIPO.items():
        _agregar(tipo, items)

    if por_crear:
        CatalogoSegmento.objects.bulk_create(por_crear, ignore_conflicts=True)
        _publicar_al_confirmar(org_id)

    return {"creados": len(por_crear), "total": len(existentes)}


@transaction.atomic
def restablecer_plantilla_estandar(
    *,
    tipo: str = "",
    desactivar_personalizados: bool = True,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> dict:
    """Restablece uno o todos los catálogos a la plantilla original guardando punto de restauración (5.2b)."""
    org_id = organizacion_actual()
    if not org_id or org_id == "*":
        raise ErrorNegocio("No hay una organización activa.", "sin-organizacion", 400)

    tipo_limpio = (tipo or "").strip()
    if tipo_limpio and tipo_limpio not in ESTANDARES_POR_TIPO:
        raise ErrorNegocio(f"Tipo de segmento desconocido: {tipo_limpio!r}.", "tipo-segmento-invalido", 400)

    tipos_objetivo = [tipo_limpio] if tipo_limpio else list(ESTANDARES_POR_TIPO.keys())
    snap = _crear_instantanea(
        org_id=org_id,
        descripcion=f"Respaldo previo a restablecer plantilla ({tipo_limpio or 'esquema completo'})",
        tipo_alcance=tipo_limpio,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
    )

    qs = CatalogoSegmento.objects.select_for_update().filter(tipo__in=tipos_objetivo)
    existentes: dict[tuple[str, str, str], CatalogoSegmento] = {
        (s.tipo, s.proyecto_codigo, s.codigo): s for s in qs
    }

    creados = 0
    restaurados = 0
    desactivados = 0
    por_crear: list[CatalogoSegmento] = []
    por_actualizar: list[CatalogoSegmento] = []
    claves_estandar: set[tuple[str, str, str]] = set()

    for t in tipos_objetivo:
        for idx, item in enumerate(ESTANDARES_POR_TIPO[t], start=1):
            cod = item[0]
            nom = item[1]
            shell = item[2] if len(item) > 2 else ""
            clave = (t, "", cod)
            claves_estandar.add(clave)
            actual = existentes.get(clave)
            if actual is None:
                por_crear.append(
                    CatalogoSegmento(
                        organizacion_id=org_id,
                        tipo=t,
                        proyecto_codigo="",
                        codigo=cod,
                        nombre=nom,
                        codigo_shell=shell,
                        orden=idx,
                        activo=True,
                    )
                )
                creados += 1
            else:
                cambio = (
                    actual.nombre != nom
                    or actual.codigo_shell != shell
                    or actual.orden != idx
                    or not actual.activo
                )
                if cambio:
                    actual.nombre = nom
                    actual.codigo_shell = shell
                    actual.orden = idx
                    actual.activo = True
                    por_actualizar.append(actual)
                    restaurados += 1

    if desactivar_personalizados:
        for clave, seg in existentes.items():
            if clave not in claves_estandar and seg.activo:
                seg.activo = False
                por_actualizar.append(seg)
                desactivados += 1

    if por_crear:
        CatalogoSegmento.objects.bulk_create(por_crear, ignore_conflicts=True)
    if por_actualizar:
        CatalogoSegmento.objects.bulk_update(por_actualizar, ["nombre", "codigo_shell", "orden", "activo"])

    registrar_cambio(
        objeto=snap,
        accion="restablecer_plantilla",
        resumen=f"Plantilla restablecida ({tipo_limpio or 'completo'}): {creados} nuevos, {restaurados} restaurados, {desactivados} desactivados",
        proyecto=tipo_limpio,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
        motivo=motivo or "Restablecimiento a la plantilla estándar",
    )
    _publicar_al_confirmar(org_id)

    total = CatalogoSegmento.objects.filter(tipo__in=tipos_objetivo, activo=True).count()
    return {
        "creados": creados,
        "restaurados": restaurados,
        "desactivados": desactivados,
        "total": total,
        "instantanea_id": snap.pk,
    }


@transaction.atomic
def actualizacion_masiva_segmentos(
    *,
    tipo: str,
    accion: str,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> dict:
    """Aplica cambios masivos sobre un tipo de segmento con instantánea previa para poder revertir (5.2b)."""
    if tipo not in CatalogoSegmento.Tipo.values:
        raise ErrorNegocio(f"Tipo de segmento desconocido: {tipo!r}.", "tipo-segmento-invalido", 400)
    if accion not in ("activar_todos", "desactivar_todos", "solo_general"):
        raise ErrorNegocio(f"Acción masiva desconocida: {accion!r}.", "datos-invalidos", 400)
    if accion == "solo_general" and tipo not in (CatalogoSegmento.Tipo.PROYECTO, CatalogoSegmento.Tipo.SUBPROYECTO):
        raise ErrorNegocio("«Solo general» aplica únicamente a Proyecto y Subproyecto.", "datos-invalidos", 400)

    org_id = organizacion_actual()
    if not org_id or org_id == "*":
        raise ErrorNegocio("No hay una organización activa.", "sin-organizacion", 400)

    etiquetas = {
        "activar_todos": f"Antes de activar todos en {tipo}",
        "desactivar_todos": f"Antes de desactivar todos en {tipo}",
        "solo_general": f"Antes de dejar solo código general en {tipo}",
    }
    snap = _crear_instantanea(
        org_id=org_id,
        descripcion=etiquetas[accion],
        tipo_alcance=tipo,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
    )

    qs = list(CatalogoSegmento.objects.select_for_update().filter(tipo=tipo))
    por_actualizar: list[CatalogoSegmento] = []
    for seg in qs:
        if accion == "activar_todos":
            nuevo = True
        elif accion == "desactivar_todos":
            nuevo = False
        else:
            nuevo = set(seg.codigo) == {"0"}
        if seg.activo != nuevo:
            seg.activo = nuevo
            por_actualizar.append(seg)

    if por_actualizar:
        CatalogoSegmento.objects.bulk_update(por_actualizar, ["activo"])
        registrar_cambio(
            objeto=snap,
            accion="lote_segmentos",
            resumen=f"Actualización en lote ({accion}) sobre {tipo}: {len(por_actualizar)} elemento(s) modificados",
            proyecto=tipo,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            motivo=motivo,
        )
        _publicar_al_confirmar(org_id)

    return {"actualizados": len(por_actualizar), "instantanea_id": snap.pk}


@transaction.atomic
def revertir_cambio_segmento(
    historial_id: int,
    *,
    actor_persona_id: str = "",
    actor_nombre: str = "",
) -> dict:
    """Revierte un cambio puntual de `CatalogoSegmento` registrado en `RegistroHistorial` (5.2b)."""
    org_id = organizacion_actual()
    if not org_id or org_id == "*":
        raise ErrorNegocio("No hay una organización activa.", "sin-organizacion", 400)

    entrada = RegistroHistorial.objects.filter(
        pk=historial_id,
        objeto_tipo="catalogos.CatalogoSegmento",
    ).first()
    if entrada is None:
        raise ErrorNegocio("No se encontró el cambio de catálogo indicado.", "no-encontrado", 404)

    try:
        seg_id = int(entrada.objeto_id)
    except (TypeError, ValueError) as exc:
        raise ErrorNegocio("Identificador de segmento inválido en historial.", "datos-invalidos", 400) from exc

    seg = CatalogoSegmento.objects.select_for_update().filter(pk=seg_id).first()
    if seg is None:
        raise ErrorNegocio("El segmento ya no existe en el catálogo.", "no-encontrado", 404)

    antes = capturar_estado(seg, CAMPOS_SEGMENTO)

    if entrada.accion == "creado":
        seg.activo = False
    else:
        if not entrada.cambios:
            raise ErrorNegocio("Este registro no tiene valores anteriores para revertir.", "datos-invalidos", 400)
        for c in entrada.cambios:
            campo = c.get("campo")
            if campo == "nombre" and isinstance(c.get("antes"), str) and c["antes"].strip():
                seg.nombre = c["antes"].strip()[:120]
            elif campo == "codigo_shell" and c.get("antes") is not None:
                seg.codigo_shell = str(c["antes"]).strip().upper()[:40]
            elif campo == "orden" and c.get("antes") is not None:
                seg.orden = int(c["antes"])
            elif campo == "activo" and c.get("antes") is not None:
                seg.activo = bool(c["antes"])

    try:
        with transaction.atomic():
            seg.save()
    except IntegrityError as exc:
        raise ErrorNegocio(
            f"El proyecto del Shell «{seg.codigo_shell}» ya está vinculado a otro número de proyecto.",
            "proyecto-shell-ya-vinculado",
            409,
        ) from exc
    despues = capturar_estado(seg, CAMPOS_SEGMENTO)
    cambios_rev = calcular_cambios(antes, despues, etiquetas=ETIQUETAS_CAMPOS)
    if cambios_rev:
        registrar_cambio(
            objeto=seg,
            accion="revertido",
            proyecto=seg.tipo,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            cambios=cambios_rev,
            motivo=f"Reversión del cambio #{entrada.pk}",
        )
        _publicar_al_confirmar(org_id)

    return {
        "segmento": serializar_segmento(seg),
        "revertido_de": entrada.pk,
    }


@transaction.atomic
def restaurar_instantanea(
    instantanea_id: int,
    *,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> dict:
    """Restaura el catálogo de segmentos a una instantánea previa (5.2b)."""
    org_id = organizacion_actual()
    if not org_id or org_id == "*":
        raise ErrorNegocio("No hay una organización activa.", "sin-organizacion", 400)

    snap = InstantaneaCatalogo.objects.filter(pk=instantanea_id).first()
    if snap is None:
        raise ErrorNegocio("No se encontró el punto de restauración.", "no-encontrado", 404)

    respaldo_nuevo = _crear_instantanea(
        org_id=org_id,
        descripcion=f"Respaldo antes de restaurar «{snap.descripcion[:120]}»",
        tipo_alcance=snap.tipo_alcance,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
    )

    qs = CatalogoSegmento.objects.select_for_update()
    if snap.tipo_alcance:
        qs = qs.filter(tipo=snap.tipo_alcance)
    actuales: dict[tuple[str, str, str], CatalogoSegmento] = {
        (s.tipo, s.proyecto_codigo, s.codigo): s for s in qs
    }

    claves_snap: set[tuple[str, str, str]] = set()
    por_crear: list[CatalogoSegmento] = []
    por_actualizar: list[CatalogoSegmento] = []
    restaurados = 0

    for item in snap.datos or []:
        t = item["tipo"]
        proy_cod = (item.get("proyecto_codigo") or "")[:10]
        cod = item["codigo"]
        claves_snap.add((t, proy_cod, cod))
        seg = actuales.get((t, proy_cod, cod))
        if seg is None:
            por_crear.append(
                CatalogoSegmento(
                    organizacion_id=org_id,
                    tipo=t,
                    proyecto_codigo=proy_cod,
                    codigo=cod,
                    nombre=item["nombre"][:120],
                    codigo_shell=(item.get("codigo_shell") or "")[:40],
                    orden=int(item.get("orden") or 0),
                    activo=bool(item.get("activo", True)),
                )
            )
            restaurados += 1
        else:
            cambio = (
                seg.nombre != item["nombre"][:120]
                or seg.codigo_shell != (item.get("codigo_shell") or "")[:40]
                or seg.orden != int(item.get("orden") or 0)
                or seg.activo != bool(item.get("activo", True))
            )
            if cambio:
                seg.nombre = item["nombre"][:120]
                seg.codigo_shell = (item.get("codigo_shell") or "")[:40]
                seg.orden = int(item.get("orden") or 0)
                seg.activo = bool(item.get("activo", True))
                por_actualizar.append(seg)
                restaurados += 1

    # Segmentos creados después de la instantánea se desactivan (nunca se eliminan).
    for clave, seg in actuales.items():
        if clave not in claves_snap and seg.activo:
            seg.activo = False
            por_actualizar.append(seg)
            restaurados += 1

    if por_crear:
        CatalogoSegmento.objects.bulk_create(por_crear, ignore_conflicts=True)
    if por_actualizar:
        CatalogoSegmento.objects.bulk_update(por_actualizar, ["nombre", "codigo_shell", "orden", "activo"])

    registrar_cambio(
        objeto=respaldo_nuevo,
        accion="revertido",
        resumen=f"Catálogo restaurado al estado «{snap.descripcion}» ({restaurados} ajustes)",
        proyecto=snap.tipo_alcance,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
        motivo=motivo or f"Restauración de instantánea #{snap.pk}",
    )
    _publicar_al_confirmar(org_id)
    return {"restaurados": restaurados, "respaldo_id": respaldo_nuevo.pk}


def listar_historial_segmentos(*, tipo: str = "", limite: int = 40) -> list[dict]:
    qs = RegistroHistorial.objects.filter(
        objeto_tipo__in=["catalogos.CatalogoSegmento", "catalogos.InstantaneaCatalogo"]
    )
    if tipo:
        qs = qs.filter(proyecto=tipo)
    if limite > 0:
        qs = qs[:limite]
    items = serializar_historial(qs)
    for item in items:
        if item["objeto_tipo"] == "catalogos.CatalogoSegmento":
            item["reversible"] = item["accion"] == "creado" or bool(item.get("cambios"))
            item["instantanea_id"] = None
        else:
            item["reversible"] = True
            try:
                item["instantanea_id"] = int(item["objeto_id"])
            except (TypeError, ValueError):
                item["instantanea_id"] = None
    return items


def listar_instantaneas(*, limite: int = 15) -> list[dict]:
    qs = InstantaneaCatalogo.objects.all()[:limite]
    return [
        {
            "id": s.pk,
            "descripcion": s.descripcion,
            "tipo_alcance": s.tipo_alcance,
            "total_segmentos": len(s.datos or []),
            "actor_nombre": s.actor_nombre or "Sistema",
            "creado_en": s.creado_en.isoformat(),
        }
        for s in qs
    ]


def asegurar_segmentos_migrados(organizacion_id: str, pares: list[tuple[str, str]]) -> None:
    """Crea segmentos históricos faltantes en la organización migrada."""
    existentes = set(CatalogoSegmento.objects.values_list("tipo", "proyecto_codigo", "codigo"))
    faltantes: list[CatalogoSegmento] = []
    for tipo, val in pares:
        if val and (tipo, "", val) not in existentes:
            faltantes.append(
                CatalogoSegmento(
                    organizacion_id=organizacion_id,
                    tipo=tipo,
                    proyecto_codigo="",
                    codigo=val,
                    nombre=f"{val} (migrado)",
                    activo=True,
                )
            )
            existentes.add((tipo, "", val))
    if faltantes:
        CatalogoSegmento.objects.bulk_create(faltantes)


def validar_y_resolver_segmentos(
    *,
    anio: str | int = "",
    numero_proyecto: str = "",
    proyecto_shell_codigo: str = "",
    subproyecto: str = "",
    departamento: str,
    tipo_documento: str,
    disciplina: str = "",
    disciplina_shell: str = "",
) -> dict:
    """Valida los 6 segmentos variables contra los catálogos activos de la organización.

    Defaults inteligentes: si `anio` viene vacío usa el año actual; si `subproyecto` viene
    vacío usa «0» (sin subproyecto). Los subproyectos pueden ser globales o específicos de `NN`.
    """
    anio_crudo = str(anio).strip() if anio is not None else ""
    anio_val = validar_anio(anio_crudo or str(now().year))
    if not isinstance(numero_proyecto, str) or not isinstance(proyecto_shell_codigo, str):
        raise ErrorNegocio("El proyecto debe ser texto.", "datos-invalidos", 400)

    activos = CatalogoSegmento.objects.filter(activo=True)
    proy_cod = numero_proyecto.strip().upper()
    proy_shell = proyecto_shell_codigo.strip().upper()
    if proy_cod:
        num_proy = normalizar_codigo_segmento(proy_cod, "numero_proyecto")
        seg_proy = activos.filter(tipo=CatalogoSegmento.Tipo.PROYECTO, codigo=num_proy).first()
        if seg_proy is None:
            raise ErrorNegocio(
                f"El valor «{num_proy}» no está activo en el catálogo de numero_proyecto de la organización.",
                "datos-invalidos",
                400,
            )
    elif proy_shell:
        seg_proy = activos.filter(tipo=CatalogoSegmento.Tipo.PROYECTO, codigo_shell__iexact=proy_shell).first()
        if seg_proy is None:
            raise ErrorNegocio(
                f"El proyecto del Shell «{proy_shell}» no tiene número de proyecto (NN) vinculado en Códigos.",
                "datos-invalidos",
                400,
            )
        num_proy = seg_proy.codigo
    else:
        raise ErrorNegocio(
            "Debes indicar «numero_proyecto» o «proyecto_shell_codigo».",
            "datos-invalidos",
            400,
        )

    sub_crudo = subproyecto.strip() if isinstance(subproyecto, str) else ""
    sub_proy = normalizar_codigo_segmento(sub_crudo or "0", "subproyecto")
    depto = normalizar_codigo_segmento(departamento, "departamento")
    tipo_doc = normalizar_codigo_segmento(tipo_documento, "tipo_documento")

    seg_sub = (
        activos.filter(
            tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
            proyecto_codigo=num_proy,
            codigo=sub_proy,
        ).first()
        or activos.filter(
            tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
            proyecto_codigo="",
            codigo=sub_proy,
        ).first()
    )
    if seg_sub is None:
        raise ErrorNegocio(
            f"El valor «{sub_proy}» no está activo en el catálogo de subproyecto de la organización.",
            "datos-invalidos",
            400,
        )
    seg_depto = activos.filter(tipo=CatalogoSegmento.Tipo.DEPARTAMENTO, codigo=depto).first()
    if seg_depto is None:
        raise ErrorNegocio(
            f"El valor «{depto}» no está activo en el catálogo de departamento de la organización.",
            "datos-invalidos",
            400,
        )
    seg_tipo = activos.filter(tipo=CatalogoSegmento.Tipo.TIPO_DOCUMENTO, codigo=tipo_doc).first()
    if seg_tipo is None:
        raise ErrorNegocio(
            f"El valor «{tipo_doc}» no está activo en el catálogo de tipo_documento de la organización.",
            "datos-invalidos",
            400,
        )

    if not isinstance(disciplina, str) or not isinstance(disciplina_shell, str):
        raise ErrorNegocio("La disciplina debe ser texto.", "datos-invalidos", 400)
    disc_cod = disciplina.strip().upper()
    disc_shell = disciplina_shell.strip().upper()
    if disc_cod:
        seg_disc = activos.filter(tipo=CatalogoSegmento.Tipo.DISCIPLINA, codigo=disc_cod).first()
    elif disc_shell:
        seg_disc = activos.filter(tipo=CatalogoSegmento.Tipo.DISCIPLINA, codigo_shell__iexact=disc_shell).first()
        if seg_disc is None:
            for candidato in activos.filter(tipo=CatalogoSegmento.Tipo.DISCIPLINA).exclude(codigo_shell=""):
                equivalentes = {p.strip().upper() for p in candidato.codigo_shell.split(",") if p.strip()}
                if disc_shell in equivalentes:
                    seg_disc = candidato
                    break
    else:
        seg_disc = None

    if seg_disc is None:
        raise ErrorNegocio(
            "Disciplina inválida o inactiva en el catálogo de la organización.",
            "datos-invalidos",
            400,
        )

    return {
        "anio": anio_val,
        "numero_proyecto": num_proy,
        "proyecto_shell": seg_proy.codigo_shell or proy_shell,
        "subproyecto": sub_proy,
        "departamento": depto,
        "disciplina": seg_disc.codigo,
        "disciplina_shell": seg_disc.codigo_shell or disc_shell,
        "tipo_documento": tipo_doc,
        "etiquetas": {
            "proyecto": seg_proy.nombre,
            "subproyecto": seg_sub.nombre,
            "departamento": seg_depto.nombre,
            "disciplina": seg_disc.nombre,
            "tipo_documento": seg_tipo.nombre,
        },
    }


def marcar_proyecto_bloqueado(numero_proyecto: str) -> None:
    cod = (numero_proyecto or "").strip().upper()
    if not cod:
        return
    CatalogoSegmento.objects.filter(
        tipo=CatalogoSegmento.Tipo.PROYECTO,
        codigo=cod,
        bloqueado_por_codigos=False,
    ).update(bloqueado_por_codigos=True)


def marcar_segmentos_bloqueados(
    *,
    numero_proyecto: str,
    subproyecto: str,
    departamento: str,
    disciplina: str,
    tipo_documento: str,
) -> None:
    """Marca como bloqueados los segmentos usados en un código emitido (D-19)."""
    marcar_proyecto_bloqueado(numero_proyecto)

    cod_proy = (numero_proyecto or "").strip().upper()
    cod_sub = (subproyecto or "").strip().upper()
    if cod_sub:
        especifico = CatalogoSegmento.objects.filter(
            tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
            proyecto_codigo=cod_proy,
            codigo=cod_sub,
        )
        if especifico.exists():
            especifico.filter(bloqueado_por_codigos=False).update(bloqueado_por_codigos=True)
        else:
            CatalogoSegmento.objects.filter(
                tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
                proyecto_codigo="",
                codigo=cod_sub,
                bloqueado_por_codigos=False,
            ).update(bloqueado_por_codigos=True)

    for tipo_seg, valor in (
        (CatalogoSegmento.Tipo.DEPARTAMENTO, departamento),
        (CatalogoSegmento.Tipo.DISCIPLINA, disciplina),
        (CatalogoSegmento.Tipo.TIPO_DOCUMENTO, tipo_documento),
    ):
        cod = (valor or "").strip().upper()
        if cod:
            CatalogoSegmento.objects.filter(
                tipo=tipo_seg,
                codigo=cod,
                bloqueado_por_codigos=False,
            ).update(bloqueado_por_codigos=True)


@transaction.atomic
def eliminar_segmento(
    *,
    segmento_id: int,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> dict:
    """Elimina un segmento del catálogo si no tiene códigos emitidos asociados ni hijos propios."""
    org_id = organizacion_actual()
    seg = CatalogoSegmento.objects.select_for_update().filter(pk=segmento_id).first()
    if seg is None:
        raise ErrorNegocio("Elemento no encontrado en el catálogo.", "no-encontrado", 404)

    if seg.tipo == CatalogoSegmento.Tipo.PROYECTO and seg.codigo == "00":
        raise ErrorNegocio("El proyecto general «00» no puede eliminarse.", "segmento-base-protegido", 409)
    if seg.tipo == CatalogoSegmento.Tipo.SUBPROYECTO and not seg.proyecto_codigo and seg.codigo == "0":
        raise ErrorNegocio("El subproyecto global «0» no puede eliminarse.", "segmento-base-protegido", 409)

    if seg.bloqueado_por_codigos:
        raise ErrorNegocio(
            f"No se puede eliminar «{seg.codigo}» porque ya tiene códigos emitidos asociados.",
            "segmento-bloqueado-por-codigos",
            409,
        )

    if seg.tipo == CatalogoSegmento.Tipo.PROYECTO:
        tiene_subproyectos = CatalogoSegmento.objects.filter(
            tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
            proyecto_codigo=seg.codigo,
        ).exists()
        if tiene_subproyectos:
            raise ErrorNegocio(
                f"El proyecto «{seg.codigo}» tiene subproyectos propios; elimínalos primero.",
                "proyecto-con-subproyectos",
                409,
            )

    estado_previo = capturar_estado(seg, CAMPOS_SEGMENTO)
    resumen = {
        "eliminado": True,
        "id": seg.pk,
        "tipo": seg.tipo,
        "proyecto_codigo": seg.proyecto_codigo,
        "codigo": seg.codigo,
        "nombre": seg.nombre,
    }
    registrar_cambio(
        objeto=seg,
        accion="eliminado",
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
        cambios=calcular_cambios(estado_previo, {}),
        motivo=motivo or f"Eliminación de {seg.tipo} {seg.codigo}",
    )
    seg.delete()
    _publicar_al_confirmar(org_id)
    return resumen


def siguiente_numero_proyecto_libre() -> str:
    usados = set(
        CatalogoSegmento.objects.filter(tipo=CatalogoSegmento.Tipo.PROYECTO).values_list("codigo", flat=True)
    )
    for n in range(1, 100):
        candidato = f"{n:02d}"
        if candidato not in usados:
            return candidato
    raise ErrorNegocio(
        "No hay números de proyecto disponibles (01–99) en la organización.",
        "sin-numeros-libres",
        409,
    )


@transaction.atomic
def reasignar_numero_proyecto(
    *,
    segmento_id: int,
    nuevo_codigo: str,
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> CatalogoSegmento:
    org_id = organizacion_actual()
    seg = CatalogoSegmento.objects.select_for_update().filter(pk=segmento_id).first()
    if seg is None:
        raise ErrorNegocio("Proyecto no encontrado en el catálogo.", "no-encontrado", 404)
    if seg.tipo != CatalogoSegmento.Tipo.PROYECTO:
        raise ErrorNegocio("Solo se puede reasignar el número de un proyecto.", "datos-invalidos", 400)
    if seg.codigo == "00":
        raise ErrorNegocio("El proyecto general «00» no puede reasignarse.", "datos-invalidos", 400)
    if seg.bloqueado_por_codigos:
        raise ErrorNegocio(
            f"El proyecto «{seg.codigo}» ya emitió códigos y su número no puede cambiarse.",
            "proyecto-bloqueado-por-codigos",
            409,
        )

    nuevo = _validar_numero_proyecto_2_digitos(nuevo_codigo)
    if nuevo == "00":
        raise ErrorNegocio("El código «00» está reservado para el proyecto general.", "datos-invalidos", 400)
    if nuevo == seg.codigo:
        return seg

    ocupado = CatalogoSegmento.objects.filter(tipo=CatalogoSegmento.Tipo.PROYECTO, codigo=nuevo).exclude(pk=seg.pk).first()
    if ocupado is not None:
        raise ErrorNegocio(
            f"El número de proyecto «{nuevo}» ya está ocupado por «{ocupado.nombre}».",
            "numero-proyecto-ocupado",
            409,
        )

    anterior = seg.codigo
    seg.codigo = nuevo
    seg.save(update_fields=["codigo", "actualizado_en"])
    CatalogoSegmento.objects.filter(
        tipo=CatalogoSegmento.Tipo.SUBPROYECTO,
        proyecto_codigo=anterior,
    ).update(proyecto_codigo=nuevo)

    registrar_cambio(
        objeto=seg,
        accion="reasignado",
        resumen=f"Reasignó el número del proyecto de {anterior} a {nuevo}",
        proyecto=seg.tipo,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
        cambios=[{"campo": "codigo", "etiqueta": "Número de proyecto", "antes": anterior, "despues": nuevo}],
        motivo=motivo,
    )
    _publicar_al_confirmar(org_id)
    return seg


@transaction.atomic
def asignar_proyecto_shell(
    *,
    codigo_shell: str,
    nombre: str,
    numero_proyecto: str = "",
    actor_persona_id: str = "",
    actor_nombre: str = "",
    motivo: str = "",
) -> CatalogoSegmento:
    cod_shell = (codigo_shell or "").strip().upper()[:40]
    nom = (nombre or "").strip()[:120]
    if not cod_shell or not nom:
        raise ErrorNegocio("Debes indicar código del Shell y nombre del proyecto.", "datos-invalidos", 400)

    existente_shell = (
        CatalogoSegmento.objects.select_for_update()
        .filter(tipo=CatalogoSegmento.Tipo.PROYECTO, codigo_shell__iexact=cod_shell)
        .first()
    )
    num_req = _validar_numero_proyecto_2_digitos(numero_proyecto) if (numero_proyecto or "").strip() else ""
    if num_req == "00":
        raise ErrorNegocio("El código «00» está reservado para el proyecto general.", "datos-invalidos", 400)

    if existente_shell is not None:
        if num_req and num_req != existente_shell.codigo:
            existente_shell = reasignar_numero_proyecto(
                segmento_id=existente_shell.pk,
                nuevo_codigo=num_req,
                actor_persona_id=actor_persona_id,
                actor_nombre=actor_nombre,
                motivo=motivo,
            )
        return crear_o_actualizar_segmento(
            tipo=CatalogoSegmento.Tipo.PROYECTO,
            codigo=existente_shell.codigo,
            nombre=nom,
            codigo_shell=cod_shell,
            orden=existente_shell.orden,
            activo=True,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            motivo=motivo,
        )

    num_objetivo = num_req or siguiente_numero_proyecto_libre()
    ocupado = CatalogoSegmento.objects.select_for_update().filter(
        tipo=CatalogoSegmento.Tipo.PROYECTO,
        codigo=num_objetivo,
    ).first()
    if ocupado is not None and (ocupado.activo or ocupado.codigo_shell):
        raise ErrorNegocio(
            f"El número de proyecto «{num_objetivo}» ya está asignado a «{ocupado.nombre}».",
            "numero-proyecto-ocupado",
            409,
        )

    orden = int(num_objetivo) if num_objetivo.isdigit() else 0
    return crear_o_actualizar_segmento(
        tipo=CatalogoSegmento.Tipo.PROYECTO,
        codigo=num_objetivo,
        nombre=nom,
        codigo_shell=cod_shell,
        orden=orden,
        activo=True,
        actor_persona_id=actor_persona_id,
        actor_nombre=actor_nombre,
        motivo=motivo,
    )


@transaction.atomic
def asignar_proyectos_shell_pendientes(
    *,
    proyectos: list[dict],
    actor_persona_id: str = "",
    actor_nombre: str = "",
) -> dict:
    vinculados = {
        c.strip().upper()
        for c in CatalogoSegmento.objects.filter(
            tipo=CatalogoSegmento.Tipo.PROYECTO,
            activo=True,
        )
        .exclude(codigo_shell="")
        .values_list("codigo_shell", flat=True)
    }
    excluidos = {
        c.strip().upper()
        for c in ProyectoShellExcluido.objects.values_list("codigo_shell", flat=True)
    }
    asignados: list[dict] = []
    for item in proyectos:
        cod = str(item.get("codigo") or "").strip().upper()
        nom = str(item.get("nombre") or cod).strip()
        if not cod or cod in vinculados or cod in excluidos:
            continue
        seg = asignar_proyecto_shell(
            codigo_shell=cod,
            nombre=nom,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            motivo="Asignación automática de proyectos del Shell",
        )
        vinculados.add(cod)
        asignados.append(serializar_segmento(seg))
    return {"asignados": asignados, "total": len(asignados)}


@transaction.atomic
def excluir_proyecto_shell(
    *,
    codigo_shell: str,
    nombre_shell: str = "",
    excluir: bool = True,
    motivo: str = "",
    actor_persona_id: str = "",
    actor_nombre: str = "",
) -> dict:
    cod = (codigo_shell or "").strip().upper()[:40]
    if not cod:
        raise ErrorNegocio("Debes indicar el código del proyecto en el Shell.", "datos-invalidos", 400)
    org_id = organizacion_actual()

    if not excluir:
        borrados, _ = ProyectoShellExcluido.objects.filter(codigo_shell__iexact=cod).delete()
        return {"codigo_shell": cod, "excluido": False, "actualizados": borrados}

    vinculado = CatalogoSegmento.objects.select_for_update().filter(
        tipo=CatalogoSegmento.Tipo.PROYECTO,
        codigo_shell__iexact=cod,
        activo=True,
    ).first()
    if vinculado is not None:
        if vinculado.bloqueado_por_codigos:
            raise ErrorNegocio(
                f"El proyecto «{vinculado.codigo}» ya emitió códigos y no puede marcarse sin codificación.",
                "proyecto-bloqueado-por-codigos",
                409,
            )
        crear_o_actualizar_segmento(
            tipo=CatalogoSegmento.Tipo.PROYECTO,
            codigo=vinculado.codigo,
            nombre=vinculado.nombre,
            codigo_shell=vinculado.codigo_shell,
            orden=vinculado.orden,
            activo=False,
            actor_persona_id=actor_persona_id,
            actor_nombre=actor_nombre,
            motivo=motivo or "Marcado sin codificación desde proyectos del Shell",
        )

    obj, _ = ProyectoShellExcluido.objects.update_or_create(
        organizacion_id=org_id,
        codigo_shell=cod,
        defaults={
            "nombre_shell": (nombre_shell or "")[:200],
            "motivo": (motivo or "")[:200],
        },
    )
    return {"codigo_shell": obj.codigo_shell, "excluido": True}


def listar_proyectos_shell_excluidos() -> list[dict]:
    return [
        {
            "codigo_shell": e.codigo_shell,
            "nombre_shell": e.nombre_shell,
            "motivo": e.motivo,
            "creado_en": e.creado_en.isoformat(),
        }
        for e in ProyectoShellExcluido.objects.all()
    ]
