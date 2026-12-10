# AGENT_RULES — Protocolo MFI de Códigos (rama `Cereipo`)

> Regla operativa obligatoria para todo asistente de IA en este repositorio.
> Aplica junto con `docs/AI_CONTEXT.md` y `docs/PLAN_ACTIVO.md`.

## 1. Modo análisis obligatorio (antes de editar)
- Lee `docs/AI_CONTEXT.md`, `docs/PLAN_ACTIVO.md` y el doc del módulo (`docs/modulos/*.md`, `docs/BUSINESS_RULES.md`, `docs/INTEGRATION.md`).
- Presenta un plan corto (**máximo 12 líneas**) con archivos a tocar, capas `Vista → Servicio → Modelo` y pruebas previstas.
- **Detente y espera la palabra `"Aprobado"`** del usuario antes de crear, editar o borrar archivos.

## 2. Prohibiciones duras (sin autorización explícita)
- **Prohibido** crear nuevas apps Django (`startapp`) o modificar `APPS_LOCALES_AUTORIZADAS` en `backend/config/test_arquitectura.py`.
- **Prohibido** instalar librerías externas (`pip`, `npm`) o alterar `requirements.txt` / `package.json`.
- **Prohibido** tocar rama `Main` (producción de PALDACA) o capas transversales (`backend/integracion/`, SSO/RLS, `backend/config/settings.py`, `db.py`, `urls.py`) fuera del alcance aprobado.
- **Prohibido** violar fronteras `D-19` (`lint-imports`): `core` e `integracion` no importan negocio; `registro` solo importa `catalogos.services`; `api` solo `services` e `integracion.permissions`.
- **Prohibido** modificar `cereipo-sso`, `@cereipo/embed` o `@cereipo/ui` desde aquí (van en `Cereipo Kit`), o refactorizar código ajeno.
- **Invariantes del motor:** nunca reutilizar consecutivos anulados, nunca desbloquear `sigla` tras primer código, nunca exponer sigla seleccionable por usuario/API.
- **Secretos y trabajo ajeno:** prohibido leer/mostrar `backend/.env`; no tocar cambios locales ajenos sin avisar.

## 3. Regla de UI y diseño
- Sigue estrictamente `Cereipo Shell/docs/Cereipo_desing_system.md` y `@cereipo/ui` sin cromo propio dentro del iframe.
- **Cero** animaciones decorativas, librerías de UI externas o layouts inventados.

## 4. El código manda sobre la documentación
- **Siempre** actualiza `docs/AI_CONTEXT.md` al hacer cambios que alteren estado, módulos o invariantes; actualiza también `docs/modulos/<modulo>.md` en la misma entrega (`D-32`).
- Si la documentación contradice al código real, **el código manda**: avisa al usuario y alinea la documentación con el código.

## 5. Cierre obligatorio de cada tarea
1. Ejecuta verificación real:
   - Backend (`backend/`): `..\venv\Scripts\python.exe manage.py check`, `..\venv\Scripts\lint-imports` y pruebas del módulo + `config.test_arquitectura`.
   - Frontend (`frontend/`): `npm run lint` y `npm run build`.
2. Entrega el **Recibo de Arquitectura**: archivos tocados, flujo `Vista → Servicio → Modelo`, decisiones técnicas con resultados reales y actualización de `docs/PLAN_ACTIVO.md` y `docs/AI_CONTEXT.md`.

## 6. Regla de Git
- Commits atómicos en español orientados al efecto de negocio en rama `Cereipo`.
- **Prohibido** ejecutar `git commit`, `git push` o `git tag` sin que el usuario lo pida explícitamente.
