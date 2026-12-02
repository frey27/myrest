# Nota de traspaso — ticket 09

- Qué se hizo (1–3 líneas): nuevo paquete `packages/idempotency`: tabla `eventos_procesados` (clave `consumidor` + `id_evento`) y `consumeOnce()`, el ayudante que todo receptor debe usar — registra el evento como procesado y corre el efecto de negocio en la misma transacción; si ya estaba registrado, devuelve `YA_PROCESADO` sin correr nada. 3 pruebas, todas en verde a la primera.
- Archivos y módulos tocados: `packages/idempotency/` (paquete nuevo completo).
- Eventos nuevos o cambiados: ninguno.
- Decisiones tomadas y por qué:
  - **La clave primaria es `(consumidor, id_evento)`, no solo `id_evento`**: dos consumidores distintos deben poder procesar el mismo evento cada uno por su cuenta (por ejemplo, Cocina y Analítica reaccionando al mismo `pedido.confirmado`); si la clave fuera solo el evento, el segundo consumidor nunca correría su efecto.
  - **`consumeOnce` no abre su propia transacción** — recibe el `client` de una transacción ya abierta por quien llama (igual que `appendToOutbox` del ticket 08). Así el registro de "procesado" y el efecto de negocio quedan atómicos sin que el ayudante tenga que saber nada del resto de la operación.
  - La tabla no lleva `sede_id` ni RLS por sede: es bookkeeping de entrega de eventos (de qué consumidor, de qué evento), no un dato de negocio de una sede. Solo `myrest_worker` tiene acceso, con la misma política RLS explícita (no `BYPASSRLS`) del ticket 08.
  - El valor que marca "ya procesado" es un `Symbol` exportado (`YA_PROCESADO`), no un string o `null`: evita que un receptor confunda por accidente un resultado de negocio real con la señal de "se descartó".
- Pruebas: qué cubren y cómo correrlas: `packages/idempotency/src/idempotency.test.ts` — 10 entregas del mismo evento al mismo consumidor (el efecto corre una sola vez), atomicidad (un efecto que falla no deja el evento marcado como procesado, un reintento real sí lo vuelve a intentar), y dos consumidores distintos procesan el mismo evento cada uno por su cuenta. `npm run test --workspace=@myrest/idempotency` (requiere Docker).
- Pendiente o riesgos:
  - Ninguno nuevo. Este ticket no encontró ningún bug real — la primera versión pasó las 3 pruebas sin cambios, a diferencia de los tickets 02, 03, 06, 07 y 08.
- Siguiente ticket sugerido: 10 — Orden por entidad, reintentos y cola de errores.
