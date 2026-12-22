-- Ticket 28: venta forzada de producto agotado.
ALTER TABLE pedidos ADD COLUMN tiene_venta_forzada boolean NOT NULL DEFAULT false;
