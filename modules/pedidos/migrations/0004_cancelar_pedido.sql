-- Ticket 26: cancelar pedido con PIN.
ALTER TABLE pedidos DROP CONSTRAINT pedidos_estado_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_estado_check CHECK (estado IN ('borrador', 'enviado', 'cancelado'));

ALTER TABLE pedidos ADD COLUMN motivo_cancelacion text;
