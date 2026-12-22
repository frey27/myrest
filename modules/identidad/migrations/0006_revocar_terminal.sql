-- Una terminal autorizada nunca se borra (regla 7 de la sección 3: igual
-- que un usuario, se desactiva conservando su historial) — se revoca
-- marcando cuándo, no eliminando la fila (hallazgo de la revisión de
-- seguridad automática: no había forma de dar de baja un dispositivo
-- perdido o robado).
ALTER TABLE terminales_autorizados ADD COLUMN IF NOT EXISTS revocado_en timestamptz;
GRANT UPDATE (revocado_en) ON terminales_autorizados TO myrest_app;
