export interface OpcionesReintento {
  maxIntentos: number;
  backoffBaseMs: number;
  /** Para pruebas: evita esperar de verdad los segundos de backoff real. */
  esperar?: (ms: number) => Promise<void>;
}

const esperaPorDefecto = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Corre `manejador` con reintentos y espera creciente (backoff exponencial).
 * Si se agotan los intentos, llama a `alAgotarIntentos` (quien decide, p. ej.,
 * guardar en la cola de errores) en vez de relanzar el error.
 */
export async function procesarConReintentos<T>(
  evento: T,
  manejador: (evento: T) => Promise<void>,
  opciones: OpcionesReintento,
  alAgotarIntentos: (evento: T, error: unknown, intentos: number) => Promise<void>,
): Promise<void> {
  const esperar = opciones.esperar ?? esperaPorDefecto;
  let intento = 0;
  while (true) {
    intento += 1;
    try {
      await manejador(evento);
      return;
    } catch (error) {
      if (intento >= opciones.maxIntentos) {
        await alAgotarIntentos(evento, error, intento);
        return;
      }
      const esperaMs = opciones.backoffBaseMs * 2 ** (intento - 1);
      await esperar(esperaMs);
    }
  }
}
