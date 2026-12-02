export { appendToOutbox, type EventoParaOutbox } from './appendToOutbox.js';
export { publishPending, type ResultadoPublicacion } from './publisher.js';
export { ensurePubSubEmulator, type EphemeralPubSub } from './ephemeralPubSub.js';
export {
  consultarPorEntidad,
  consultarPorSede,
  consultarPorFecha,
  type EventoGuardado,
} from './consultas.js';
