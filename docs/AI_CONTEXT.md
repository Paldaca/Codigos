# AI_CONTEXT — Códigos (rama `Cereipo`)

> Enciclopedia técnica para asistentes de IA e ingeniería.
> Reglas: [`AGENT_RULES.md`](AGENT_RULES.md) · Trabajo en curso: [`PLAN_ACTIVO.md`](PLAN_ACTIVO.md). Revisado: 2026-12-15.

## 1. Qué es

Aplicación **Códigos** (`APP_CODIGO = "codigos"`, API local `8102`, web `5192`, contenedor `8053`) para **configurar, generar, consultar y anular códigos estructurados de documentos y planos** en 8 segmentos:

1. **Modo manual (SPA React):** embebida en Cereipo Shell mediante `@cereipo/embed` + `@cereipo/ui`, con identidad cromática **Morado Pastel** (`--mod-*` en `frontend/src/ui/tokens.css`) y componentes reutilizables de zoom y formularios enriquecidos (`VisorZoomSegmentos`, `TarjetaFormulario`, `CampoEnriquecido`, `Conmutador` en `frontend/src/ui/componentes.tsx`).
2. **Modo automático (`D-16` `codigos/generar-codigos`):** consumida por apps autorizadas (principalmente `Control de Documentos`) vía HMAC-SHA256 (`X-Cereipo-*`) con reserva en lote, confirmación, anulación, consulta y catálogos activos.

## 2. Arquitectura Django (`backend/`)

Stack: Python 3.12 · Django 6.1 · DRF · PostgreSQL 17 (RLS `D-27`, `cereipo_codigos`) · Redis (`REDIS_DB_LOCAL = 2`) · `cereipo-sso` (`v0.5.0`) · React 19 + TypeScript + Vite 6.

Regla `D-19` verificada en `backend/.importlinter` (`lint-imports`, 5 contratos):
- `core`: validadores, excepciones, utilidades (sin imports de negocio ni integración).
- `integracion`: SSO, manifiesto, `/salud/`, ámbitos, maestros `codigos.catalogos`, avisos, RLS.
- `catalogos`: `ConfiguracionOrganizacion`, `CatalogoSegmento` (con `proyecto_codigo` para subproyectos por proyecto y `bloqueado_por_codigos`), `InstantaneaCatalogo`, `ProyectoShellExcluido` y `services/`.
- `registro`: `ContadorSecuencia`, `CodigoRegistro`, `SolicitudAnulacion`, `services/` y `migrar_desde_mysql` (solo importa `catalogos.services`).
- `api`: servicio `codigos/generar-codigos` (solo importa `catalogos.services`, `registro.services` e `integracion.permissions`).

## 3. Reglas invariables

- **Sigla fija por tenant:** `{SIGLA_ORG}` vive en `ConfiguracionOrganizacion`; bloqueada tras el primer código (`bloqueada_por_codigos = True`) y nunca seleccionable por usuario ni API.
- **Atomicidad e idempotencia:** `ContadorSecuencia` usa `select_for_update()` ordenado determinísticamente + `clave_idempotencia` para evitar colisiones o duplicados.
- **Trazabilidad:** anular marca `CodigoRegistro.estado = "anulado"` con historial auditable (`cereipo_sso.historial`), sin borrar ni reutilizar consecutivos.
- **Rama `Main` congelada:** producción PALDACA (`codigos.cpaldaca.com`); toda evolución Cereipo vive en la rama **`Cereipo`**.
- **Apps locales autorizadas (`backend/config/test_arquitectura.py`):** `core`, `integracion`, `catalogos`, `registro`, `api`.

## 4. Mapa rápido y verificación

- Reglas y cierre: [`AGENT_RULES.md`](AGENT_RULES.md) · [`PLAN_ACTIVO.md`](PLAN_ACTIVO.md) · [`HISTORIAL_FASES.md`](HISTORIAL_FASES.md) · [`README.md`](README.md).
- Negocio y arquitectura: [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`BUSINESS_RULES.md`](BUSINESS_RULES.md) · [`NOMENCLATURA_Y_MOTOR.md`](NOMENCLATURA_Y_MOTOR.md) · [`INTEGRATION.md`](INTEGRATION.md) · [`CEREIPO.md`](CEREIPO.md) · [`AUDITORIA_INTERFACES.md`](AUDITORIA_INTERFACES.md).
- Módulos: [`modulos/integracion.md`](modulos/integracion.md) · [`modulos/catalogos.md`](modulos/catalogos.md) · [`modulos/registro.md`](modulos/registro.md) · [`modulos/api.md`](modulos/api.md).

```powershell
# Backend (desde Codigos/backend)
..\venv\Scripts\python.exe manage.py check
..\venv\Scripts\lint-imports
..\venv\Scripts\python.exe manage.py test
# Frontend (desde Codigos/frontend)
npm run lint
npm run build
```
