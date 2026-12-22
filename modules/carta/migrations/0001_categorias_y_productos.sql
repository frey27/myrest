-- Ticket 19: Carta — categorías y productos de una sede
-- (docs/referencia/03-mvp-modulos-y-reglas.md, sección 4).
--
-- Carta es dueña de sus propias tablas (CLAUDE.md, regla 2): sede_id NO
-- referencia la tabla `sedes` de Identidad — eso sería una consulta entre
-- módulos. Carta aprende qué sedes existen al recibir `local.creado`
-- (docs/referencia/04-catalogo-de-eventos.md); aquí solo se guarda el valor
-- y las políticas RLS lo aíslan igual que en los demás módulos.
--
-- Todas las referencias entre tablas de Carta (categoría de un producto,
-- componente de un combo, producto de un acompañamiento) son claves
-- foráneas COMPUESTAS que incluyen sede_id, nunca solo el id. Una FK de una
-- sola columna (REFERENCES categorias(id)) solo comprueba que la fila
-- exista en alguna sede — permitiría que un producto de la sede A quedara
-- apuntando a una categoría o a otro producto de la sede B (hallazgo de
-- revisión de seguridad automática). FOREIGN KEY (sede_id, x) REFERENCES
-- tabla (sede_id, id) exige que ambas columnas coincidan.

CREATE TABLE IF NOT EXISTS categorias (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  nombre text NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  activa boolean NOT NULL DEFAULT true,
  UNIQUE (sede_id, id)
);

ALTER TABLE categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE categorias FORCE ROW LEVEL SECURITY;
CREATE POLICY categorias_propia_sede ON categorias
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON categorias FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON categorias TO myrest_app;

-- Contador del código de producto: autogenerado y secuencial por sede
-- (docs/00-decisiones-que-prevalecen.md, erratas de la sección 4). Un
-- UPDATE...RETURNING (o su INSERT inicial) es atómico por fila: no hace
-- falta advisory lock ni leer MAX()+1, que sí tendría condición de carrera.
CREATE TABLE IF NOT EXISTS producto_contadores (
  sede_id uuid PRIMARY KEY,
  siguiente_codigo integer NOT NULL DEFAULT 1
);

ALTER TABLE producto_contadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE producto_contadores FORCE ROW LEVEL SECURITY;
CREATE POLICY producto_contadores_propia_sede ON producto_contadores
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON producto_contadores FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON producto_contadores TO myrest_app;

CREATE TABLE IF NOT EXISTS productos (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  codigo integer NOT NULL,
  nombre text NOT NULL,
  descripcion_corta text,
  precio integer NOT NULL CHECK (precio >= 0),
  id_categoria uuid NOT NULL,
  estado text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'oculto')),
  estacion text,
  afecta_igv boolean NOT NULL DEFAULT true,
  en_oferta boolean NOT NULL DEFAULT false,
  descuento_tipo text CHECK (descuento_tipo IN ('porcentaje', 'monto')),
  descuento_valor integer CHECK (descuento_valor > 0),
  es_combo boolean NOT NULL DEFAULT false,
  UNIQUE (sede_id, codigo),
  UNIQUE (sede_id, id),
  FOREIGN KEY (sede_id, id_categoria) REFERENCES categorias (sede_id, id)
);

ALTER TABLE productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos FORCE ROW LEVEL SECURITY;
CREATE POLICY productos_propia_sede ON productos
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON productos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON productos TO myrest_app;

-- Variantes: excluyentes entre sí (se elige una sola al vender). Guardan su
-- propio ajuste de precio en céntimos (puede ser 0).
CREATE TABLE IF NOT EXISTS producto_variantes (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  nombre text NOT NULL,
  ajuste_precio integer NOT NULL DEFAULT 0,
  FOREIGN KEY (sede_id, producto_id) REFERENCES productos (sede_id, id)
);

ALTER TABLE producto_variantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE producto_variantes FORCE ROW LEVEL SECURITY;
CREATE POLICY producto_variantes_propia_sede ON producto_variantes
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON producto_variantes FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON producto_variantes TO myrest_app;

-- Acompañamientos incluidos: referencian otro producto de la misma sede
-- (ej. "papas fritas" también se vende solo) y siguen la estación del
-- producto principal. Multi-seleccionables entre sí.
CREATE TABLE IF NOT EXISTS producto_acompanamientos (
  sede_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  acompanamiento_id uuid NOT NULL,
  PRIMARY KEY (producto_id, acompanamiento_id),
  FOREIGN KEY (sede_id, producto_id) REFERENCES productos (sede_id, id),
  FOREIGN KEY (sede_id, acompanamiento_id) REFERENCES productos (sede_id, id)
);

ALTER TABLE producto_acompanamientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE producto_acompanamientos FORCE ROW LEVEL SECURITY;
CREATE POLICY producto_acompanamientos_propia_sede ON producto_acompanamientos
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON producto_acompanamientos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON producto_acompanamientos TO myrest_app;

-- Extras opcionales con costo adicional (ej. "+ queso S/3"). A diferencia
-- de las variantes, son multi-seleccionables entre sí.
CREATE TABLE IF NOT EXISTS producto_extras (
  id uuid PRIMARY KEY,
  sede_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  nombre text NOT NULL,
  precio integer NOT NULL CHECK (precio >= 0),
  FOREIGN KEY (sede_id, producto_id) REFERENCES productos (sede_id, id)
);

ALTER TABLE producto_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE producto_extras FORCE ROW LEVEL SECURITY;
CREATE POLICY producto_extras_propia_sede ON producto_extras
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON producto_extras FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON producto_extras TO myrest_app;

-- Combos: producto compuesto por componentes (otros productos de la misma
-- sede); cada componente va a su propia estación, que se lee de su propio
-- producto (no se duplica aquí).
CREATE TABLE IF NOT EXISTS combo_componentes (
  sede_id uuid NOT NULL,
  combo_id uuid NOT NULL,
  componente_id uuid NOT NULL,
  cantidad integer NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  PRIMARY KEY (combo_id, componente_id),
  FOREIGN KEY (sede_id, combo_id) REFERENCES productos (sede_id, id),
  FOREIGN KEY (sede_id, componente_id) REFERENCES productos (sede_id, id)
);

ALTER TABLE combo_componentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE combo_componentes FORCE ROW LEVEL SECURITY;
CREATE POLICY combo_componentes_propia_sede ON combo_componentes
  USING (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid)
  WITH CHECK (sede_id = NULLIF(current_setting('app.sede_id', true), '')::uuid);
REVOKE ALL ON combo_componentes FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON combo_componentes TO myrest_app;
