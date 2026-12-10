"""Candado arquitectónico de Códigos: bloquea apps Django no autorizadas."""

from __future__ import annotations

from django.conf import settings
from django.test import SimpleTestCase

APPS_LOCALES_AUTORIZADAS = frozenset(
    {
        "core",
        "integracion",
        "catalogos",
        "registro",
        "api",
    }
)

APPS_EXTERNAS_AUTORIZADAS = frozenset(
    {
        "django.contrib.admin",
        "django.contrib.auth",
        "django.contrib.contenttypes",
        "django.contrib.sessions",
        "django.contrib.messages",
        "django.contrib.staticfiles",
        "rest_framework",
        "cereipo_sso",
    }
)


class ArquitecturaAppsTests(SimpleTestCase):
    """Evita la creación o registro de apps Django fuera de la lista blanca."""

    def test_installed_apps_solo_contiene_apps_autorizadas(self):
        autorizadas = APPS_LOCALES_AUTORIZADAS | APPS_EXTERNAS_AUTORIZADAS
        instaladas = set(settings.INSTALLED_APPS)
        self.assertEqual(sorted(instaladas - autorizadas), [])

    def test_apps_locales_autorizadas_estan_registradas(self):
        instaladas = set(settings.INSTALLED_APPS)
        self.assertEqual(sorted(APPS_LOCALES_AUTORIZADAS - instaladas), [])

    def test_no_existen_carpetas_startapp_no_autorizadas_en_backend(self):
        permitidas_en_disco = APPS_LOCALES_AUTORIZADAS | {"config"}
        detectadas = {
            ruta.name
            for ruta in settings.BASE_DIR.iterdir()
            if ruta.is_dir() and ((ruta / "apps.py").exists() or (ruta / "models.py").exists())
        }
        self.assertEqual(sorted(detectadas - permitidas_en_disco), [])
