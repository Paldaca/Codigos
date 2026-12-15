from rest_framework import serializers


class ConfiguracionOrganizacionSerializer(serializers.Serializer):
    sigla = serializers.CharField(max_length=10)
    correo_notificacion = serializers.EmailField(required=False, allow_blank=True, default="")
    notificar_por_correo = serializers.BooleanField(required=False, default=False)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class SegmentoCrearSerializer(serializers.Serializer):
    tipo = serializers.CharField(max_length=20)
    proyecto_codigo = serializers.CharField(max_length=10, required=False, allow_blank=True, default="")
    codigo = serializers.CharField(max_length=10)
    nombre = serializers.CharField(max_length=120)
    codigo_shell = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    orden = serializers.IntegerField(min_value=0, max_value=32000, required=False, default=0)
    activo = serializers.BooleanField(required=False, default=True)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class SegmentoActualizarSerializer(serializers.Serializer):
    nombre = serializers.CharField(max_length=120, required=False)
    codigo_shell = serializers.CharField(max_length=40, required=False, allow_blank=True)
    orden = serializers.IntegerField(min_value=0, max_value=32000, required=False)
    activo = serializers.BooleanField(required=False)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class ReasignarNumeroProyectoSerializer(serializers.Serializer):
    nuevo_codigo = serializers.CharField(max_length=10)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class AsignarProyectoShellSerializer(serializers.Serializer):
    asignar_todos = serializers.BooleanField(required=False, default=False)
    codigo_shell = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    nombre = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    numero_proyecto = serializers.CharField(max_length=10, required=False, allow_blank=True, default="")
    proyectos = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class ExcluirProyectoShellSerializer(serializers.Serializer):
    codigo_shell = serializers.CharField(max_length=40)
    nombre_shell = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    excluir = serializers.BooleanField(required=False, default=True)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class RestablecerPlantillaSerializer(serializers.Serializer):
    tipo = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    desactivar_personalizados = serializers.BooleanField(required=False, default=True)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


class LoteSegmentosSerializer(serializers.Serializer):
    tipo = serializers.CharField(max_length=20)
    accion = serializers.ChoiceField(choices=["activar_todos", "desactivar_todos", "solo_general"])
    motivo = serializers.CharField(required=False, allow_blank=True, default="")
