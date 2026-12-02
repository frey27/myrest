# Etiquetas de triage

Las skills hablan de cinco roles canónicos. MyRest ya usa cuatro de ellos, definidos en `docs/referencia/07-tickets-originales.md` y en `docs/tickets/_plantilla.md`; no usa `needs-triage` ni `wontfix`.

| Label en mattpocock/skills | Label en MyRest | Significado |
|---|---|---|
| `needs-triage` | *(sin uso)* | Un ticket nuevo entra directo como `ready-for-agent` o `needs-info`, no pasa por triage previo |
| `needs-info` | `needs-info` | Falta un dato del dueño (ver "Pendientes" en `docs/00-decisiones-que-prevalecen.md`) |
| `ready-for-agent` | `ready-for-agent` | Listo para tomarse |
| `ready-for-human` | `ready-for-human` | Lo debe hacer una persona (p. ej. alta con el proveedor de facturación) |
| `wontfix` | *(sin uso)* | MyRest no descarta tickets así; lo fuera de alcance queda en "Fuera de alcance" de `docs/01-especificacion-mvp.md` |
| — | `blocked` | Espera a que termine otro ticket (ver "Bloqueado por" en cada ticket) |

Cuando una skill mencione un rol sin equivalente en MyRest (`needs-triage`, `wontfix`), usa el label más cercano de la columna derecha o deja el ticket en `needs-info` con la razón.
