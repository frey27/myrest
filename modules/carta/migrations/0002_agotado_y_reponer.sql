-- Ticket 20: marcar un producto como agotado y reponerlo
-- (docs/referencia/03-mvp-modulos-y-reglas.md, sección 4).
ALTER TABLE productos DROP CONSTRAINT productos_estado_check;
ALTER TABLE productos ADD CONSTRAINT productos_estado_check CHECK (estado IN ('activo', 'oculto', 'agotado'));

-- Hora de reposición opcional: sin ella, el producto queda agotado hasta
-- reponerlo a mano.
ALTER TABLE productos ADD COLUMN hora_reposicion timestamptz;
