-- Ticket 40: una línea quitada de un pedido modificado, o un pedido
-- cancelado, no borra sus ítems de cocina en silencio — se marcan
-- "retirado" (visible para la estación, no vuelven a sonar como nuevos).

ALTER TABLE items_cocina DROP CONSTRAINT items_cocina_estado_check;
ALTER TABLE items_cocina ADD CONSTRAINT items_cocina_estado_check
  CHECK (estado IN ('nuevo', 'en_preparacion', 'listo', 'retirado'));
