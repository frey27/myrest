export interface EventoConEntidad {
  id_entidad: string;
  ocurrido_en: string;
}

/**
 * Procesa una tanda de eventos agrupados por `id_entidad`: dentro de una
 * misma entidad, siempre en orden de `ocurrido_en` (sin importar el orden
 * de llegada); entre entidades distintas, en paralelo — un evento atascado
 * de una entidad no retrasa el procesamiento de las demás.
 */
export async function procesarEnOrdenPorEntidad<T extends EventoConEntidad>(
  eventos: T[],
  manejador: (evento: T) => Promise<void>,
): Promise<void> {
  const porEntidad = new Map<string, T[]>();
  for (const evento of eventos) {
    const lista = porEntidad.get(evento.id_entidad) ?? [];
    lista.push(evento);
    porEntidad.set(evento.id_entidad, lista);
  }

  await Promise.all(
    Array.from(porEntidad.values()).map(async (lista) => {
      const enOrden = [...lista].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
      for (const evento of enOrden) {
        await manejador(evento);
      }
    }),
  );
}
