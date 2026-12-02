---
description: Cierra una etapa con los cuatro revisores. Uso: /review-stage N
---
Etapa $ARGUMENTS. Lanza en paralelo los agentes auditor-pruebas-unitarias, auditor-contratos, auditor-sistema y auditor-seguridad-arquitectura sobre el código y `docs/etapas/etapa-$ARGUMENTS.md`. Consolida hallazgos por severidad, corrige los críticos con tickets nuevos y verifica CI en verde. Resume para el autor qué probar a mano en las tablets.
