import json
from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings

from cereipo_sso.organizacion import con_organizacion
from cereipo_sso.pruebas import payload_de_ejemplo, shell_simulado

from catalogos.services import (
    crear_o_actualizar_segmento,
    guardar_configuracion,
    marcar_sigla_bloqueada,
    sembrar_catalogos_estandar,
    validar_y_resolver_segmentos,
)

MEMORIA = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
COOKIE = "cereipo_shell_sesion"


def _payload(org_id: str, permisos: list[str]):
    return payload_de_ejemplo(
        organizacion={"id": org_id, "codigo": f"org-{org_id}", "nombre": f"Org {org_id}", "zona_horaria": "UTC"},
        aplicacion={
            "codigo": "codigos",
            "rol": "administrador",
            "permisos": permisos,
            "disciplinas": "*",
            "roles": {"administrador": {"permisos": permisos, "alcance_disciplina": "todas"}},
        },
        proyectos=[],
    )


@override_settings(CEREIPO_SSO_ACTIVO=True, CACHES=MEMORIA)
class CatalogosTests(TestCase):
    def setUp(self):
        cache.clear()
        self.patch_sync = mock.patch("integracion.services.maestros.sincronizar_maestro", return_value={"creados": 1})
        self.patch_sync.start()
        self.addCleanup(self.patch_sync.stop)

    def test_sigla_fija_por_org_y_bloqueada_tras_uso(self):
        with con_organizacion("100"):
            cfg = guardar_configuracion(sigla="pal", actor_persona_id="10", actor_nombre="Ana")
            self.assertEqual(cfg.sigla, "PAL")
            marcar_sigla_bloqueada()

        with shell_simulado(_payload("100", ["codigos:catalogos:administrar", "codigos:registro:ver"])):
            self.client.cookies[COOKIE] = "s1"
            r = self.client.put(
                "/api/catalogos/organizacion/",
                data=json.dumps({"sigla": "OTRA"}),
                content_type="application/json",
            )
            self.assertEqual(r.status_code, 409)
            self.assertEqual(r.json()["error"], "sigla-bloqueada")

    def test_sembrar_y_resolver_disciplina_shell(self):
        with con_organizacion("100"):
            res = sembrar_catalogos_estandar()
            self.assertGreaterEqual(res["creados"], 70)
            crear_o_actualizar_segmento(tipo="proyecto", codigo="14", nombre="Planta Norte")
            crear_o_actualizar_segmento(tipo="subproyecto", proyecto_codigo="14", codigo="A", nombre="Frente A")
            seg = validar_y_resolver_segmentos(
                anio="2026",
                numero_proyecto="14",
                subproyecto="A",
                departamento="IN",
                disciplina_shell="CIV",
                tipo_documento="PLA",
            )
            self.assertEqual(seg["disciplina"], "C")
            self.assertEqual(seg["disciplina_shell"], "CIV")
            self.assertEqual(seg["etiquetas"]["subproyecto"], "Frente A")

    def test_on_commit_publica_snapshot_no_vacio_con_rls(self):
        with mock.patch("integracion.services.maestros.sincronizar_maestro", return_value={"creados": 1}) as m_sync:
            with self.captureOnCommitCallbacks(execute=True):
                with con_organizacion("100"):
                    guardar_configuracion(sigla="PAL", actor_persona_id="10", actor_nombre="Ana")
            m_sync.assert_called_once()
            _, kwargs = m_sync.call_args
            registros = kwargs["registros"]
            self.assertTrue(any(r["clave"] == "organizacion:config" and r["datos"]["sigla"] == "PAL" for r in registros))

    def test_aislamiento_rls_modelos_catalogos(self):
        from django.db import connection
        from catalogos.models import CatalogoSegmento, ConfiguracionOrganizacion

        with con_organizacion("100"):
            ConfiguracionOrganizacion.objects.create(sigla="PAL")
            CatalogoSegmento.objects.create(tipo="disciplina", codigo="C", nombre="Civil")

        with con_organizacion("200"):
            for modelo in (ConfiguracionOrganizacion, CatalogoSegmento):
                with connection.cursor() as cursor:
                    cursor.execute(f'SELECT count(*) FROM "{modelo._meta.db_table}"')
                    self.assertEqual(cursor.fetchone()[0], 0)
            with self.assertRaises(Exception):
                ConfiguracionOrganizacion.objects.create(organizacion_id="100", sigla="HACK")

    def test_personalizar_restablecer_plantilla_y_revertir(self):
        from django.db import connection
        from catalogos.models import CatalogoSegmento, InstantaneaCatalogo

        with con_organizacion("100"):
            sembrar_catalogos_estandar()

        with shell_simulado(_payload("100", ["codigos:catalogos:administrar", "codigos:registro:ver"])):
            self.client.cookies[COOKIE] = "s1"

            # 1. Agregar un segmento personalizado y editar uno estándar
            r_add = self.client.post(
                "/api/catalogos/segmentos/",
                data=json.dumps({"tipo": "disciplina", "codigo": "S", "nombre": "Seguridad Industrial"}),
                content_type="application/json",
            )
            self.assertEqual(r_add.status_code, 201)
            with con_organizacion("100"):
                seg_m = CatalogoSegmento.objects.get(tipo="disciplina", codigo="M")
            r_edit = self.client.patch(
                f"/api/catalogos/segmentos/{seg_m.pk}/",
                data=json.dumps({"nombre": "Mecánica Pesada", "activo": False}),
                content_type="application/json",
            )
            self.assertEqual(r_edit.status_code, 200)

            # 2. Consultar historial y revertir la edición de Mecánica
            r_hist = self.client.get("/api/catalogos/segmentos/historial/?tipo=disciplina")
            self.assertEqual(r_hist.status_code, 200)
            eventos = r_hist.json()["resultados"]
            ev_edit = next(e for e in eventos if e["accion"] == "editado" and str(seg_m.pk) == e["objeto_id"])
            r_rev = self.client.post(f"/api/catalogos/segmentos/revertir/{ev_edit['id']}/")
            self.assertEqual(r_rev.status_code, 200)
            self.assertEqual(r_rev.json()["segmento"]["nombre"], "Mecánica")
            self.assertTrue(r_rev.json()["segmento"]["activo"])

            # 3. Editar de nuevo y restablecer la plantilla estándar de disciplinas
            self.client.patch(
                f"/api/catalogos/segmentos/{seg_m.pk}/",
                data=json.dumps({"nombre": "Mecánica Editada"}),
                content_type="application/json",
            )
            r_reset = self.client.post(
                "/api/catalogos/restablecer-plantilla/",
                data=json.dumps({"tipo": "disciplina", "desactivar_personalizados": True}),
                content_type="application/json",
            )
            self.assertEqual(r_reset.status_code, 200)
            datos_reset = r_reset.json()
            self.assertEqual(datos_reset["restaurados"], 1)
            self.assertEqual(datos_reset["desactivados"], 1)

            with con_organizacion("100"):
                seg_custom = CatalogoSegmento.objects.get(tipo="disciplina", codigo="S")
                self.assertFalse(seg_custom.activo)

            # 4. Revertir el restablecimiento restaurando la instantánea previa
            snap_id = datos_reset["instantanea_id"]
            r_snap = self.client.post(f"/api/catalogos/instantaneas/{snap_id}/restaurar/")
            self.assertEqual(r_snap.status_code, 200)
            with con_organizacion("100"):
                seg_custom.refresh_from_db()
                seg_m.refresh_from_db()
                self.assertTrue(seg_custom.activo)
                self.assertEqual(seg_m.nombre, "Mecánica Editada")

        # 5. Verificar RLS en InstantaneaCatalogo
        with con_organizacion("200"):
            with connection.cursor() as cursor:
                cursor.execute(f'SELECT count(*) FROM "{InstantaneaCatalogo._meta.db_table}"')
                self.assertEqual(cursor.fetchone()[0], 0)

    def test_unicidad_proyecto_shell_y_resolucion_automatica(self):
        from core.exceptions import ErrorNegocio

        with con_organizacion("100"):
            sembrar_catalogos_estandar()
            crear_o_actualizar_segmento(
                tipo="proyecto",
                codigo="14",
                nombre="Planta Norte",
                codigo_shell="P-014",
            )
            crear_o_actualizar_segmento(
                tipo="subproyecto",
                proyecto_codigo="14",
                codigo="A",
                nombre="Frente A",
            )
            with self.assertRaises(ErrorNegocio) as exc:
                crear_o_actualizar_segmento(
                    tipo="proyecto",
                    codigo="15",
                    nombre="Otro proyecto",
                    codigo_shell="p-014",
                )
            self.assertEqual(exc.exception.estado_http, 409)
            self.assertEqual(exc.exception.codigo, "proyecto-shell-ya-vinculado")

            seg = validar_y_resolver_segmentos(
                anio="2026",
                proyecto_shell_codigo="P-014",
                subproyecto="A",
                departamento="IN",
                disciplina_shell="CIV",
                tipo_documento="PLA",
            )
            self.assertEqual(seg["numero_proyecto"], "14")
            self.assertEqual(seg["proyecto_shell"], "P-014")

    def test_asignacion_proyectos_shell_exclusiones_y_reasignacion(self):
        from catalogos.models import CatalogoSegmento
        from catalogos.services import (
            asignar_proyecto_shell,
            asignar_proyectos_shell_pendientes,
            excluir_proyecto_shell,
            listar_proyectos_shell_excluidos,
            marcar_proyecto_bloqueado,
            reasignar_numero_proyecto,
        )
        from core.exceptions import ErrorNegocio

        with con_organizacion("100"):
            sembrar_catalogos_estandar()
            p1 = asignar_proyecto_shell(codigo_shell="PRY-ALPHA", nombre="Proyecto Alpha")
            self.assertEqual(p1.codigo, "01")
            self.assertEqual(p1.codigo_shell, "PRY-ALPHA")

            crear_o_actualizar_segmento(
                tipo="subproyecto",
                proyecto_codigo="01",
                codigo="A",
                nombre="Fase Alpha",
            )
            reasignado = reasignar_numero_proyecto(segmento_id=p1.pk, nuevo_codigo="08")
            self.assertEqual(reasignado.codigo, "08")
            self.assertTrue(
                CatalogoSegmento.objects.filter(
                    tipo="subproyecto", proyecto_codigo="08", codigo="A"
                ).exists()
            )

            # Tras emitir código en 08, queda bloqueado para reasignar NN
            marcar_proyecto_bloqueado("08")
            with self.assertRaises(ErrorNegocio) as exc:
                reasignar_numero_proyecto(segmento_id=reasignado.pk, nuevo_codigo="09")
            self.assertEqual(exc.exception.codigo, "proyecto-bloqueado-por-codigos")

            # Excluir uno del Shell y asignar masivamente el resto
            excluir_proyecto_shell(codigo_shell="PRY-SIN-COD", nombre_shell="Interno sin código", excluir=True)
            self.assertEqual(len(listar_proyectos_shell_excluidos()), 1)

            lote = asignar_proyectos_shell_pendientes(
                proyectos=[
                    {"codigo": "PRY-ALPHA", "nombre": "Proyecto Alpha"},
                    {"codigo": "PRY-SIN-COD", "nombre": "Interno sin código"},
                    {"codigo": "PRY-BETA", "nombre": "Proyecto Beta"},
                ]
            )
            self.assertEqual(lote["total"], 1)
            self.assertEqual(lote["asignados"][0]["codigo"], "01")
            self.assertEqual(lote["asignados"][0]["codigo_shell"], "PRY-BETA")

    def test_subproyectos_aislados_por_proyecto(self):
        from core.exceptions import ErrorNegocio

        with con_organizacion("100"):
            sembrar_catalogos_estandar()
            crear_o_actualizar_segmento(tipo="proyecto", codigo="04", nombre="Planta 4")
            crear_o_actualizar_segmento(tipo="proyecto", codigo="05", nombre="Planta 5")
            crear_o_actualizar_segmento(tipo="subproyecto", proyecto_codigo="04", codigo="A", nombre="Frente Norte 04")
            crear_o_actualizar_segmento(tipo="subproyecto", proyecto_codigo="05", codigo="A", nombre="Frente Sur 05")
            crear_o_actualizar_segmento(tipo="subproyecto", proyecto_codigo="04", codigo="B", nombre="Exclusivo 04")

            seg4 = validar_y_resolver_segmentos(
                anio="2026",
                numero_proyecto="04",
                subproyecto="A",
                departamento="IN",
                disciplina="C",
                tipo_documento="PLA",
            )
            seg5 = validar_y_resolver_segmentos(
                anio="2026",
                numero_proyecto="05",
                subproyecto="A",
                departamento="IN",
                disciplina="C",
                tipo_documento="PLA",
            )
            self.assertEqual(seg4["etiquetas"]["subproyecto"], "Frente Norte 04")
            self.assertEqual(seg5["etiquetas"]["subproyecto"], "Frente Sur 05")

            # B solo existe en 04, no debe pasar en 05
            with self.assertRaises(ErrorNegocio):
                validar_y_resolver_segmentos(
                    anio="2026",
                    numero_proyecto="05",
                    subproyecto="B",
                    departamento="IN",
                    disciplina="C",
                    tipo_documento="PLA",
                )

            # 0 sigue siendo global para cualquier proyecto
            seg0 = validar_y_resolver_segmentos(
                anio="2026",
                numero_proyecto="05",
                subproyecto="0",
                departamento="IN",
                disciplina="C",
                tipo_documento="PLA",
            )
            self.assertEqual(seg0["subproyecto"], "0")

    def test_admin_organizacion_puede_administrar_proyectos_y_sincronizar(self):
        with con_organizacion("100"):
            sembrar_catalogos_estandar()

        payload_admin = payload_de_ejemplo(
            organizacion={"id": "100", "codigo": "org-100", "nombre": "Org 100", "zona_horaria": "UTC"},
            es_admin_organizacion=True,
            aplicacion={
                "codigo": "codigos",
                "rol": "consulta",
                "permisos": ["codigos:inicio:ver"],
                "disciplinas": "*",
                "roles": {"consulta": {"permisos": ["codigos:inicio:ver"], "alcance_disciplina": "todas"}},
            },
            proyectos=[],
        )
        with shell_simulado(payload_admin):
            self.client.cookies[COOKIE] = "s1"
            r = self.client.post(
                "/api/catalogos/proyectos-shell/asignar/",
                data=json.dumps({"codigo_shell": "PRY-ADM", "nombre": "Proyecto Admin"}),
                content_type="application/json",
            )
            self.assertEqual(r.status_code, 201)
            self.assertEqual(r.json()["segmento"]["codigo"], "01")

    def test_eliminar_segmento_y_subproyecto_sin_codigos(self):
        from catalogos.models import CatalogoSegmento
        from catalogos.services import eliminar_segmento, marcar_segmentos_bloqueados
        from core.exceptions import ErrorNegocio

        with con_organizacion("100"):
            sembrar_catalogos_estandar()
            proy = crear_o_actualizar_segmento(tipo="proyecto", codigo="06", nombre="Planta 6")
            sub = crear_o_actualizar_segmento(
                tipo="subproyecto", proyecto_codigo="06", codigo="A", nombre="Frente A"
            )
            depto = crear_o_actualizar_segmento(tipo="departamento", codigo="XX", nombre="Prueba")

            # No se puede eliminar proyecto mientras tenga subproyectos propios
            with self.assertRaises(ErrorNegocio) as exc_proy:
                eliminar_segmento(segmento_id=proy.pk)
            self.assertEqual(exc_proy.exception.codigo, "proyecto-con-subproyectos")

            # Eliminar subproyecto sin códigos asociados sí funciona
            res_sub = eliminar_segmento(segmento_id=sub.pk)
            self.assertTrue(res_sub["eliminado"])
            self.assertFalse(CatalogoSegmento.objects.filter(pk=sub.pk).exists())

            # Si se bloquea por código emitido, ya no se puede eliminar
            marcar_segmentos_bloqueados(
                numero_proyecto="06",
                subproyecto="0",
                departamento="XX",
                disciplina="C",
                tipo_documento="PLA",
            )
            with self.assertRaises(ErrorNegocio) as exc_bloq:
                eliminar_segmento(segmento_id=depto.pk)
            self.assertEqual(exc_bloq.exception.codigo, "segmento-bloqueado-por-codigos")

            # No se puede eliminar proyecto general 00 ni subproyecto global 0
            seg00 = CatalogoSegmento.objects.get(tipo="proyecto", codigo="00")
            with self.assertRaises(ErrorNegocio) as exc_base:
                eliminar_segmento(segmento_id=seg00.pk)
            self.assertEqual(exc_base.exception.codigo, "segmento-base-protegido")
