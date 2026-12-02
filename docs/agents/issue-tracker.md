# Issue tracker: markdown local en docs/tickets/

Los tickets de MyRest viven como archivos markdown en `docs/tickets/`. Sin GitHub Issues, sin `.scratch/`: no hay repo remoto todavía y el proyecto ya fijó esta convención en `CLAUDE.md` y `prompts/inicio-sesion.md`.

## Convenciones

- Un archivo por ticket: `docs/tickets/NN-slug.md`, con `docs/tickets/_plantilla.md` como base.
- Encabezado con etapa y épica de origen: `Etapa: N · Épica: EX-NN`.
- El estado va en la sección `## Estado` del archivo, con uno de los valores de `docs/agents/triage-labels.md`.
- Los criterios de aceptación van como checklist en `## Criterios de aceptación`.
- Las épicas y tickets de referencia (E0–E12, 71 tickets) están en `docs/referencia/07-tickets-originales.md`; se convierten a `docs/tickets/` uno a uno, en el orden de `docs/06-plan-de-etapas.md`.
- El cierre de un ticket se documenta en una nota de traspaso aparte (`prompts/handoff-template.md`), no dentro del archivo del ticket.

## Cuando una skill dice "publish to the issue tracker"

Crear un archivo nuevo en `docs/tickets/` con el formato de `_plantilla.md`.

## Cuando una skill dice "fetch the relevant ticket"

Leer el archivo en `docs/tickets/NN-slug.md` referenciado.
