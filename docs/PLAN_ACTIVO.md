# PLAN_ACTIVO — Códigos (`codigos` · rama `Cereipo`)

> Plan vivo de micro-entregas. Reglas en [`AGENT_RULES.md`](AGENT_RULES.md).
> Fases cerradas (F5 `5.1`–`5.7`): [`HISTORIAL_FASES.md`](HISTORIAL_FASES.md).

## 1. Estabilización y cierre de integración
- [x] Fase 5 (`5.1`–`5.6`) implementada en local (`core`, `integracion`, `catalogos`, `registro`, `api`)
- [x] Consolidar proyectos del Shell (`asignar`, `reasignar` antes de emitir códigos, `excluir`), subproyectos por proyecto, correo con proyecto/subproyecto y permisos admin en `integracion/`, `catalogos/`, `registro/` y `frontend/`
- [x] Prototipo animado de **Configuración de Códigos** con zoom dividido (`VisorZoomSegmentos`), formularios enriquecidos reutilizables (`TarjetaFormulario`, `CampoEnriquecido`, `Conmutador`) y paleta **Morado Pastel** (`--mod-*`) declarada en `Cereipo_desing_system.md`
- [ ] Verificar versión fijada de `cereipo-sso` en `requirements.txt` tras cierre de F9 en `Cereipo Kit`

## 2. Corte a producción (F13)
- [ ] `13.2b` Ejecutar migración histórica desde MySQL (`manage.py migrar_desde_mysql`) en ventana coordinada con PALDACA (conteo, duplicados y continuidad de `ContadorSecuencia`)
- [ ] Despliegue a producción de Cereipo con respaldo y vuelta atrás probados
