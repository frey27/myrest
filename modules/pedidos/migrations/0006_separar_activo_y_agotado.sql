-- Ticket 28 (revisión de seguridad): "disponible" mezclaba dos señales
-- distintas de Carta (oculto vs agotado, ambas llegan como activo=false
-- en producto.actualizado) en un solo booleano. agregarItemForzado debe
-- distinguirlas: solo se puede forzar un producto agotado, nunca uno
-- oculto (el dueño lo retiró a propósito, por otra razón).
ALTER TABLE productos_espejo RENAME COLUMN disponible TO activo;
ALTER TABLE productos_espejo ADD COLUMN agotado boolean NOT NULL DEFAULT false;
