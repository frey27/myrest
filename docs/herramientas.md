# Herramientas y proceso de desarrollo

## Roles
- **Project Skill** (activarlo en el chat: `/project-skill`): planeación. `to-spec`, `to-tickets` (rebanadas verticales, bloqueos explícitos), `grill-me`, `handoff`, `tdd`, `code-review`.
- **Superpowers**: motor de ejecución dentro de Claude Code (planes, subagentes, TDD, verificación). Usarlo para cada ticket.
- **Ponytail**: empezar en modo ligero. Puertos, eventos y pruebas son no negociables (ya están en CLAUDE.md). Reevaluar tras la etapa 1. Si estorba a los revisores, excluirlos con `PONYTAIL_SUBAGENT_MATCHER`. Requiere `node` en el PATH.
- **Claude-mem**: con pinzas. Menos observaciones inyectadas, solo localhost, nunca credenciales en prompts, usar `<private>` para datos sensibles. La verdad vive en `docs/` y en los tickets, no en la memoria.
- **Graphify**: más adelante. Cuando el repo pase ~200 archivos, probar 48 h; conservarlo solo si baja el consumo diario de tokens ≥5×. Mantener `docs/` y `src/` separados (ya lo están) y no inventar configuración antes.
- Medir el costo de los plugins con `/context` al iniciar cada etapa.

## Proceso por ticket
1. Leer ticket y etapa. 2. Pruebas primero desde los criterios. 3. Implementar. 4. CI local. 5. Nota de traspaso. 6. Nuevo ticket en sesión nueva.

## Revisores (agentes con contexto propio, `.claude/agents/`)
1. `auditor-pruebas-unitarias` — escribe/audita pruebas desde requisitos, no desde el código.
2. `auditor-contratos` — módulos contra el catálogo de eventos y contratos públicos.
3. `auditor-sistema` — flujo completo con dobles de Nubefact e impresora.
4. `auditor-seguridad-arquitectura` — RLS, PIN, secretos, reglas automáticas de la sección 12.

CI en GitHub Actions es el árbitro. Los revisores son IA: no sustituyen la aceptación manual del autor en las tablets.

## Seguridad
Sin credenciales (Nubefact, Meta, gateway) en repo, prompts ni memoria. Secret Manager en nube; `.env.example` sin valores. El sistema está en la nube y es alcanzable públicamente: proteger la API y, en v1.5, la web de pedidos.
