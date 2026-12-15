"""Modelos de configuración de sigla por organización y catálogos de segmentos (tarea 5.2)."""

from __future__ import annotations

from django.db import models
from django.db.models import Q
from django.db.models.functions import Upper

from cereipo_sso.aislamiento import ModeloDeOrganizacion


class ConfiguracionOrganizacion(ModeloDeOrganizacion):
    """Configuración única por organización: fija el primer segmento `{SIGLA_ORG}`."""

    sigla = models.CharField("sigla de organización", max_length=10)
    correo_notificacion = models.EmailField("correo de notificación", blank=True)
    notificar_por_correo = models.BooleanField("notificar por correo", default=False)
    bloqueada_por_codigos = models.BooleanField("sigla bloqueada por códigos emitidos", default=False)
    creado_en = models.DateTimeField("creado en", auto_now_add=True)
    actualizado_en = models.DateTimeField("actualizado en", auto_now=True)

    class Meta(ModeloDeOrganizacion.Meta):
        verbose_name = "configuración de organización"
        verbose_name_plural = "configuraciones de organización"
        constraints = [
            models.UniqueConstraint(fields=["organizacion_id"], name="codigos_config_organizacion_unica"),
        ]

    def __str__(self) -> str:
        return f"{self.sigla} (org={self.organizacion_id})"


class CatalogoSegmento(ModeloDeOrganizacion):
    """Catálogo configurable en datos para los segmentos del código (tarea 5.2)."""

    class Tipo(models.TextChoices):
        PROYECTO = "proyecto", "Número de proyecto (NN)"
        SUBPROYECTO = "subproyecto", "Subproyecto (S)"
        DEPARTAMENTO = "departamento", "Departamento (DEPT)"
        DISCIPLINA = "disciplina", "Disciplina (DISC)"
        TIPO_DOCUMENTO = "tipo_documento", "Tipo de documento / plano (TIPO)"

    tipo = models.CharField("tipo de segmento", max_length=20, choices=Tipo.choices)
    proyecto_codigo = models.CharField(
        "proyecto padre (NN)",
        max_length=10,
        blank=True,
        default="",
        help_text="Opcional para subproyectos: vincula el subproyecto a un número de proyecto (NN). Vacío = global.",
    )
    codigo = models.CharField("código", max_length=10)
    nombre = models.CharField("nombre", max_length=120)
    codigo_shell = models.CharField(
        "código equivalente en el Shell",
        max_length=40,
        blank=True,
        help_text="Opcional (D-39): ej. CIV en el Shell equivale a C en Códigos.",
    )
    orden = models.PositiveSmallIntegerField("orden", default=0)
    activo = models.BooleanField("activo", default=True)
    bloqueado_por_codigos = models.BooleanField("bloqueado por códigos emitidos", default=False)
    creado_en = models.DateTimeField("creado en", auto_now_add=True)
    actualizado_en = models.DateTimeField("actualizado en", auto_now=True)

    class Meta(ModeloDeOrganizacion.Meta):
        verbose_name = "elemento de catálogo"
        verbose_name_plural = "elementos de catálogo"
        ordering = ["tipo", "proyecto_codigo", "orden", "codigo"]
        constraints = [
            models.UniqueConstraint(
                fields=["organizacion_id", "tipo", "proyecto_codigo", "codigo"],
                name="codigos_segmento_unico_por_org",
            ),
            models.UniqueConstraint(
                "organizacion_id",
                Upper("codigo_shell"),
                condition=Q(tipo="proyecto", activo=True) & ~Q(codigo_shell=""),
                name="codigos_proyecto_shell_unico",
            ),
        ]
        indexes = [
            models.Index(fields=["organizacion_id", "tipo", "activo"], name="codigos_seg_lookup_idx"),
            models.Index(fields=["organizacion_id", "tipo", "proyecto_codigo", "activo"], name="codigos_seg_proy_idx"),
        ]

    def __str__(self) -> str:
        if self.proyecto_codigo:
            return f"{self.tipo} ({self.proyecto_codigo}): {self.codigo} · {self.nombre}"
        return f"{self.tipo}: {self.codigo} · {self.nombre}"


class ProyectoShellExcluido(ModeloDeOrganizacion):
    """Proyecto del Shell marcado explícitamente como sin codificación en Códigos."""

    codigo_shell = models.CharField("código en Shell", max_length=40)
    nombre_shell = models.CharField("nombre en Shell", max_length=200, blank=True)
    motivo = models.CharField("motivo", max_length=200, blank=True)
    creado_en = models.DateTimeField("creado en", auto_now_add=True)

    class Meta(ModeloDeOrganizacion.Meta):
        verbose_name = "proyecto del Shell excluido"
        verbose_name_plural = "proyectos del Shell excluidos"
        ordering = ["codigo_shell"]
        constraints = [
            models.UniqueConstraint(
                fields=["organizacion_id", "codigo_shell"],
                name="codigos_proy_shell_excluido_unico",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.codigo_shell} (excluido)"


class InstantaneaCatalogo(ModeloDeOrganizacion):
    """Punto de restauración del catálogo de segmentos para revertir cambios en bloque (tarea 5.2b)."""

    descripcion = models.CharField("descripción", max_length=200)
    tipo_alcance = models.CharField("tipo afectado", max_length=20, blank=True, default="")
    datos = models.JSONField("estado de segmentos", default=list)
    actor_persona_id = models.CharField("actor (persona_id)", max_length=64, blank=True)
    actor_nombre = models.CharField("actor (nombre)", max_length=200, blank=True)
    creado_en = models.DateTimeField("creado en", auto_now_add=True)

    class Meta(ModeloDeOrganizacion.Meta):
        verbose_name = "instantánea de catálogo"
        verbose_name_plural = "instantáneas de catálogo"
        ordering = ["-creado_en", "-id"]

    def __str__(self) -> str:
        return f"{self.descripcion} ({self.creado_en:%Y-%m-%d %H:%M})"
