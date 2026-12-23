-- Ticket 35: Cocina — estaciones y tabla de ruteo
-- (docs/referencia/03-mvp-modulos-y-reglas.md, sección 7; decisión del
-- dueño 2026-12-22 en docs/00-decisiones-que-prevalecen.md).
--
-- Cocina es dueña de sus propias tablas (CLAUDE.md, regla 2): no referencia
-- las tablas de Carta ni de Identidad — aprende de ellas por eventos.

CREATE TABLE IF NOT EXISTS estaciones (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  nombre text NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  es_despacho boolean NOT NULL DEFAULT false,
  es_productiva boolean NOT NULL DEFAULT true,
  es_default boolean NOT NULL DEFAULT false,
  umbral_amarillo_segundos integer NOT NULL DEFAULT 300,
  umbral_rojo_segundos integer NOT NULL DEFAULT 600,
  UNIQUE (sede_id, id),
  UNIQUE (sede_id, nombre)
);

ALTER TABLE estaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE estaciones FORCE ROW LEVEL SECURITY;
CREATE POLICY estaciones_propia_sede ON estaciones
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON estaciones FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON estaciones TO myrest_app;
-- myrest_worker también lee estaciones (nunca escribe aquí): al aplicar
-- pedido.confirmado (ticket 36) resuelve la estación de cada línea,
-- llamando resolverEstacion con withSede (fija app.sede_id igual que una
-- sesión de app) — la política de arriba ya lo cubre, solo falta el grant.
GRANT SELECT ON estaciones TO myrest_worker;

-- Tabla de ruteo: resuelve a qué estación va una línea por producto,
-- categoría, si es un acompañamiento (no el producto principal) y canal.
-- Una regla puede dejar cualquiera de estos cuatro campos en NULL (aplica
-- sin importar ese campo); la más específica (menos NULLs) gana — ver
-- `resolverEstacion` en src/ruteo.ts, que hace el ranking en código, no SQL.
CREATE TABLE IF NOT EXISTS rutas_cocina (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  id_estacion uuid NOT NULL,
  id_producto uuid,
  id_categoria uuid,
  tipo_linea text CHECK (tipo_linea IN ('principal', 'acompanamiento')),
  canal text CHECK (canal IN ('salon', 'llevar', 'delivery')),
  activa boolean NOT NULL DEFAULT true,
  UNIQUE (sede_id, id),
  FOREIGN KEY (sede_id, id_estacion) REFERENCES estaciones (sede_id, id)
);

ALTER TABLE rutas_cocina ENABLE ROW LEVEL SECURITY;
ALTER TABLE rutas_cocina FORCE ROW LEVEL SECURITY;
CREATE POLICY rutas_cocina_propia_sede ON rutas_cocina
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON rutas_cocina FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON rutas_cocina TO myrest_app;
GRANT SELECT ON rutas_cocina TO myrest_worker;
