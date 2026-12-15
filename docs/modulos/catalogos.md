# Módulo `catalogos` (`backend/catalogos/`)

> Responsabilidad: configuración única de sigla por organización y catálogos editables de segmentos (tarea 5.2 + publicación maestra 5.5).

## 1. Modelos (`catalogos/models.py`)

- **`ConfiguracionOrganizacion` (`ModeloDeOrganizacion`)**:
  - `sigla` (`2..10` caracteres alfanuméricos en mayúsculas): prefijo fijo `{SIGLA_ORG}` de todos los códigos de la organización.
  - `correo_notificacion`, `notificar_por_correo`: configuración SMTP por organización.
  - `bloqueada_por_codigos`: se vuelve `True` al emitirse o reservarse el primer código; impide editar `sigla` posteriormente (`409 sigla-bloqueada`).
- **`CatalogoSegmento` (`ModeloDeOrganizacion`)**:
  - `tipo`: `proyecto` (`NN`), `subproyecto` (`S`), `departamento` (`DEPT`), `disciplina` (`DISC`), `tipo_documento` (`TIPO`).
  - `proyecto_codigo`: opcional para `subproyecto`, vincula el subproyecto a un `NN` específico (vacío = global, p. ej. `0`).
  - `codigo` (`1..10` caracteres en mayúsculas), `nombre`, `codigo_shell` (opcional, D-39), `orden`, `activo`, `bloqueado_por_codigos` (impide reasignar `NN` tras emitir códigos).
  - Restricción única por `(organizacion_id, tipo, proyecto_codigo, codigo)`.
- **`ProyectoShellExcluido` (`ModeloDeOrganizacion`)**:
  - Registra proyectos de `shell.proyectos` marcados explícitamente como sin codificación (reversibles).

## 2. Servicios (`catalogos/services/`)

- **`organizacion.py`**: obtener/actualizar `ConfiguracionOrganizacion`, `obtener_sigla_obligatoria`, `obtener_y_bloquear_sigla` (con `select_for_update()`), `marcar_sigla_bloqueada` y `configurar_migracion_organizacion`.
- **`segmentos.py`**: CRUD de segmentos (incluida eliminación segura cuando `bloqueado_por_codigos=False`), listado agrupado (`catalogo_agrupado`), `sembrar_catalogos_estandar()` (siembra `00` y `0` + departamentos/disciplinas/tipos desde `semillas.py`), asignación individual y masiva de proyectos del Shell (`asignar_proyecto_shell`, `asignar_proyectos_shell_pendientes`), reasignación segura de `NN` (`reasignar_numero_proyecto`), exclusiones (`excluir_proyecto_shell`), bloqueo (`marcar_proyecto_bloqueado`, `marcar_segmentos_bloqueados`) y resolución tolerante (`validar_y_resolver_segmentos` con subproyectos por proyecto).
- **`semillas.py`**: constantes `PROYECTOS_ESTANDAR` (`00`), `SUBPROYECTOS_ESTANDAR` (`0`), `DEPARTAMENTOS_ESTANDAR`, `DISCIPLINAS_ESTANDAR` y `TIPOS_DOCUMENTO_ESTANDAR`.
- **`publicacion.py`**: `construir_snapshot_catalogos()` lee la configuración/segmentos (incluyendo `proyecto_codigo` y `bloqueado_por_codigos`) dentro de la transacción/RLS y `publicar_snapshot_catalogos()` los publica en `on_commit` bajo el maestro `codigos.catalogos` (también expone `publicar_catalogos_activos()` para invocación directa).

## 3. Endpoints REST (`backend/catalogos/urls.py`)

Permisos: `EsAdminOConPermiso("codigos:catalogos:administrar")` (habilita tanto roles de Códigos como administradores de organización).

- `GET/PUT /api/catalogos/organizacion/`
- `GET /api/catalogos/organizacion/historial/`
- `GET/POST /api/catalogos/segmentos/`
- `PATCH/DELETE /api/catalogos/segmentos/<int:segmento_id>/`
- `POST /api/catalogos/segmentos/<int:segmento_id>/reasignar/`
- `POST /api/catalogos/proyectos-shell/asignar/`
- `GET /api/catalogos/proyectos-shell/excluidos/`
- `POST /api/catalogos/proyectos-shell/excluir/`
- `GET /api/catalogos/segmentos/historial/`
- `POST /api/catalogos/segmentos/lote/`
- `POST /api/catalogos/segmentos/revertir/<int:historial_id>/`
- `POST /api/catalogos/sembrar-estandar/`
- `POST /api/catalogos/restablecer-plantilla/`
- `GET /api/catalogos/instantaneas/`
- `POST /api/catalogos/instantaneas/<int:instantanea_id>/restaurar/`
