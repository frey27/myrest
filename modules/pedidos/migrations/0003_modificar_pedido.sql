-- Ticket 25: modificar un pedido confirmado.
-- Nada se borra: una edición marca la línea anterior como no vigente y, si
-- corresponde, agrega una nueva con una versión superior. El historial
-- completo queda en la tabla.
ALTER TABLE pedido_items ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE pedido_items ADD COLUMN vigente boolean NOT NULL DEFAULT true;
