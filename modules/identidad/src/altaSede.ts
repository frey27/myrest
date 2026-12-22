import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import type { ProveedorIdentidad } from './proveedorIdentidad.js';
import { localCreado } from './eventos.js';

export interface DatosAltaSede {
  idLocal: string;
  nombreLocal: string;
  ruc?: string;
  zonaHoraria: string;
  correoDueno: string;
}

/**
 * Crea una sede y su usuario dueño. Rechaza si el dueño no completó el 2FA
 * exigido por el puerto de inicio de sesión (docs/tickets/13): no queda ni
 * sede ni usuario ni evento si el acceso no está activo.
 */
export async function altaDeSedeYDueno(pool: Pool, proveedor: ProveedorIdentidad, datos: DatosAltaSede): Promise<void> {
  const resultado = await proveedor.registrarDueno(datos.correoDueno);

  if (resultado.estado !== 'activo') {
    throw new Error(`el dueño no puede completar el acceso (${resultado.estado})`);
  }

  await withSede(pool, datos.idLocal, async (client: PoolClient) => {
    await client.query('INSERT INTO sedes (id, nombre, ruc, zona_horaria) VALUES ($1, $2, $3, $4)', [
      datos.idLocal,
      datos.nombreLocal,
      datos.ruc ?? null,
      datos.zonaHoraria,
    ]);

    await client.query(
      'INSERT INTO usuarios (sede_id, alias, id_proveedor_identidad, mfa_activo) VALUES ($1, $2, $3, true)',
      [datos.idLocal, 'dueño', resultado.idProveedor],
    );

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.idLocal,
      tipo: localCreado.tipo,
      version: localCreado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.idLocal,
      id_correlacion: randomUUID(),
      actor: 'sistema-alta-sede',
      contenido: {
        id_local: datos.idLocal,
        nombre_local: datos.nombreLocal,
        ruc: datos.ruc,
        zona_horaria: datos.zonaHoraria,
      },
    });
  });
}
