from django.db import migrations


def marcar_segmentos_usados(apps, schema_editor):
    CodigoRegistro = apps.get_model("registro", "CodigoRegistro")
    CatalogoSegmento = apps.get_model("catalogos", "CatalogoSegmento")

    usados = (
        CodigoRegistro.objects.values_list(
            "organizacion_id",
            "numero_proyecto",
            "subproyecto",
            "departamento",
            "disciplina",
            "tipo_documento",
        )
        .distinct()
    )

    for org_id, proy, sub, depto, disc, tipo_doc in usados:
        if proy:
            CatalogoSegmento.objects.filter(
                organizacion_id=org_id,
                tipo="proyecto",
                codigo=proy,
                bloqueado_por_codigos=False,
            ).update(bloqueado_por_codigos=True)

        if sub:
            especifico = CatalogoSegmento.objects.filter(
                organizacion_id=org_id,
                tipo="subproyecto",
                proyecto_codigo=proy or "",
                codigo=sub,
            )
            if especifico.exists():
                especifico.filter(bloqueado_por_codigos=False).update(bloqueado_por_codigos=True)
            else:
                CatalogoSegmento.objects.filter(
                    organizacion_id=org_id,
                    tipo="subproyecto",
                    proyecto_codigo="",
                    codigo=sub,
                    bloqueado_por_codigos=False,
                ).update(bloqueado_por_codigos=True)

        for tipo_seg, valor in (
            ("departamento", depto),
            ("disciplina", disc),
            ("tipo_documento", tipo_doc),
        ):
            if valor:
                CatalogoSegmento.objects.filter(
                    organizacion_id=org_id,
                    tipo=tipo_seg,
                    codigo=valor,
                    bloqueado_por_codigos=False,
                ).update(bloqueado_por_codigos=True)


class Migration(migrations.Migration):
    dependencies = [
        ("registro", "0001_initial"),
        ("catalogos", "0004_proyectoshellexcluido_alter_catalogosegmento_options_and_more"),
    ]

    operations = [
        migrations.RunPython(marcar_segmentos_usados, migrations.RunPython.noop),
    ]
