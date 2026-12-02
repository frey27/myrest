# MyRest — POS + CRM para restaurantes

SaaS peruano de suscripción mensual fija (sin comisión por ventas). Piloto: pollería "Las Nieves" (1 sede, ~350 pedidos/día, delivery 30–40 %). Idioma de trabajo: español.

## Lee primero (en este orden)
1. `docs/00-decisiones-que-prevalecen.md` — manda sobre cualquier otro documento.
2. `docs/01-especificacion-mvp.md` — qué construir.
3. `docs/etapas/etapa-N.md` — la etapa en curso (requisitos, pruebas, criterios de salida).
4. `docs/tickets/` — un ticket por sesión. `docs/referencia/` solo se consulta; puede traer datos superados.

## Stack
TypeScript en todo, Node 26 LTS, monorepo, React/Next.js PWA, PostgreSQL 18 con RLS, Google Cloud São Paulo (Cloud Run, Cloud SQL, Pub/Sub, Secret Manager, Cloud Storage), Terraform, GitHub Actions. Sin Redis, Memorystore ni Cloud Armor en el MVP.

## Reglas que no se rompen
1. La sede es el límite de aislamiento: toda tabla de negocio lleva `sede_id` y política RLS.
2. Un módulo es dueño de sus tablas; los módulos se hablan por contratos públicos o eventos. Nada de consultas ni imports entre módulos.
3. Todo cambio relevante emite un evento (outbox + Pub/Sub, consumidores idempotentes) con su usuario responsable.
4. Terceros (Nubefact, impresión, WhatsApp, pasarela, Identity Platform) solo detrás de puertos con adaptador y doble de pruebas.
5. Dinero en enteros (céntimos). Fechas en UTC con zona de la sede. IDs UUID.
6. Sin datos personales en eventos ni logs; solo seudónimo de cliente. Nunca credenciales en el repo ni en prompts.
7. El servidor decide permisos, precios y totales. Acciones sensibles piden PIN del encargado.
8. Los comprobantes SUNAT NO se envían solos: quedan pendientes y el dueño aprueba (ver decisiones).

## Forma de trabajar
- Una sesión = un ticket. Contexto limpio; al terminar, escribe nota de traspaso (`prompts/handoff-template.md`).
- Pruebas primero (`tdd`), derivadas de los criterios del ticket, no del código.
- Un ticket está terminado cuando: criterios cumplidos, CI en verde, revisores sin hallazgos críticos, nota de traspaso escrita.
- Ante duda de negocio: pregunta; no inventes. Lo no confirmado está en `docs/00-...` sección "Pendientes".
- Mantén este archivo corto. Detalle en `docs/`, no aquí.

## Herramientas
Ver `docs/herramientas.md` (Superpowers, Project Skill, Ponytail, Claude-mem con límites, Graphify más adelante). Revisores en `.claude/agents/`; comando `/review-stage`.

## Agent skills

### Issue tracker

Markdown local en `docs/tickets/` (sin GitHub Issues, sin `.scratch/`). Ver `docs/agents/issue-tracker.md`.

### Triage labels

`ready-for-agent`, `needs-info`, `blocked`, `ready-for-human` (sin `needs-triage` ni `wontfix`). Ver `docs/agents/triage-labels.md`.

### Domain docs

single-context; aún sin `GLOSSARY.md` ni `docs/adr/` (se crean cuando haga falta). Ver `docs/agents/domain.md`.
