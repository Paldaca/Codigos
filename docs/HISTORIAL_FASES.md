# HISTORIAL_FASES — Códigos (rama `Cereipo`)

> **Archivo histórico de solo referencia (no adjuntar con `@` en sesiones activas).**
> Pendientes activos: [`PLAN_ACTIVO.md`](PLAN_ACTIVO.md).

## 1. Fase 5 · Códigos integrado (cerrada en local `2026-11-25`)

| Tarea | Alcance implementado |
|---|---|
| `5.1` | Base PostgreSQL propia (`cereipo_codigos`) con RLS, cookie `cereipo_codigos_sesion`, `cereipo-sso>=0.5.0` y `/salud/`. |
| `5.2` / `5.2b` | `ConfiguracionOrganizacion` (sigla fija por org), `CatalogoSegmento` editable, `InstantaneaCatalogo` con reversión y pantalla visual de esquema. |
| `5.3` / `5.4` | `ContadorSecuencia` (`select_for_update`), `CodigoRegistro`, `SolicitudAnulacion`, idempotencia concurrente y API declarada `codigos/generar-codigos` (`D-16`). |
| `5.5` / `5.6` | Publicación de `codigos.catalogos` en `maestros/` del Shell, renombre a `registro`, 5 apps `D-19` con `import-linter` y SPA embebida (`@cereipo/embed`, `@cereipo/ui`). |
| `5.7` | Comando idempotente `manage.py migrar_desde_mysql` probado con fixture JSON (ejecución real en `13.2b`). |

Detalle de diseño y transición en [`CEREIPO.md`](CEREIPO.md) y auditoría previa de UI en [`AUDITORIA_INTERFACES.md`](AUDITORIA_INTERFACES.md).
