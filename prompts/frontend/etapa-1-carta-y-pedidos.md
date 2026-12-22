# Prompts de Figma — Etapa 1 (Carta y Pedidos)

5 pantallas, una por ticket/necesidad real de la Etapa 1 (`docs/etapas/etapa-1.md`, épicas E3 y E4). Cada prompt es independiente, pensado para pegar directo en Figma (modo "Make"/generación de diseño). Todas para tablet en horizontal (1280×800 aprox.), dedo como puntero, luz de cocina/caja de un restaurante real — no oficina.

## Identidad visual real (pollerialasnieves.com) — versión corta para pegar junto a cada prompt

La versión larga con el razonamiento completo queda más abajo, solo de referencia; para Figma usa este bloque corto (cabe junto a cualquier prompt de pantalla sin pasar de 2000 caracteres):

> Marca real "Las Nieves": acento único amarillo `#FACC15` (solo botones/estados activos, nunca fondo de tarjeta ni tonos variados), negro `#000000` (texto/header), fondo `#F9FAFB`, verde `#25D366` solo en acciones de confirmar/enviar, tipografía condensada en mayúsculas (Bebas Neue) en títulos y precios grandes, esquinas muy redondeadas. Back-office/POS, no marketing: rápido y denso. NO usar: pasteles, colores distintos por tarjeta, íconos ilustrativos o gráficos de dato, numeración decorativa, aire de dashboard SaaS genérico — pensar en un POS real (Toast, Square).

**Cómo usar**: Figma no recuerda un prompt al siguiente — pega el bloque corto de arriba junto con el prompt de cada pantalla (no la versión larga de abajo, que es solo para que tú leas el razonamiento).

<details>
<summary>Versión larga (solo para referencia, no pegar en Figma)</summary>

Tomada del sitio real de Las Nieves (CSS computado, no apreciación visual):

- **Amarillo de marca**: `#FACC15` — color de acento principal (botones primarios, badges destacados, barra de estado).
- **Negro**: `#000000` — texto principal, header, elementos de alto contraste.
- **Fondo**: `#F9FAFB` (gris casi blanco, no blanco puro) — fondo base de las pantallas.
- **Verde WhatsApp**: `#25D366` — reservar solo para acciones de "enviar"/"confirmar" positivas.
- **Tipografía display**: **Bebas Neue** (condensada, mayúsculas) para títulos y números grandes; una sans-serif legible normal (ej. Inter) para el resto.
- **Formas**: esquinas muy redondeadas (`rounded-2xl`, ~16px), sombras suaves, nada de bordes rectos duros.
- Son pantallas de **back-office/POS**, no la web de marketing: rápidas y eficientes, no "promocionales" — pero con la misma paleta/tipografía para que el staff reconozca la marca.

**Qué NO hacer** (Figma tiende a esto si no se le prohíbe explícitamente): nada de pasteles ni un color distinto por tarjeta; nada de íconos ilustrativos o gráficos tipo dato/medidor para representar un producto (si hace falta miniatura, un ícono plano de una línea basta, o mejor ninguno — priorizar texto); nada de numeración decorativa ni botones flotantes sin acción clara; no es un dashboard SaaS genérico — pensar en un POS real (Toast, Square), alta densidad, cero decoración sin función.

</details>

---

## 1. Editor de carta (administración)

Pantalla de administración de carta para tablet, pollería. Panel izquierdo angosto con categorías en lista vertical: Pollo a la brasa, Otros platos, Acompañamientos, Bebidas, Promociones; la seleccionada con fondo amarillo pálido, el resto en blanco. Panel derecho: grid de tarjetas de producto (3-4 columnas), TODAS con el mismo fondo blanco y el mismo borde, sin color distinto entre ellas. Cada tarjeta, en texto plano sin ningún ícono ni ilustración: nombre, precio (S/, Bebas Neue, grande), badge de estado solo con texto ("Activo" verde, "Agotado" negro/rojo oscuro). Debajo, botón de texto "Marcar agotado" (o "Reactivar") con borde fino, sin relleno; al tocarlo, modal simple con campo opcional "hora de reposición". Ejemplos reales en Pollo a la brasa: "1 pollo — S/71 — Activo", "½ pollo — S/41 — Activo", "¼ de pollo — S/21 — Activo", "⅛ de pollo — S/13 — Agotado". Barra superior con buscador y botón "+ Nuevo producto" amarillo sólido a la derecha. Tocar una tarjeta abre el panel de edición (prompt 1b). Tipografía legible a distancia de brazo, botones grandes para dedo.

## 1b. Panel de edición de producto (detalle)

Panel lateral deslizante de tablet (no modal de pantalla completa) que se abre al tocar un producto en el editor de carta. Encabezado: nombre del producto grande y, junto a él, pequeño y gris, el código autogenerado de solo lectura (ej. "POL-001", nunca editable). Formulario en orden: nombre, descripción corta, precio (campo numérico con "S/"), categoría (desplegable), toggle "Lleva IGV", estación de preparación (horno/cocina/despacho, chips de selección única). Sección "Variantes": chips de selección única (ej. "entero", "½", "¼", "⅛"). Sección "Complementos" con dos grupos: "Acompañamientos" (chips de selección múltiple, ej. "papas", "ensalada", sin costo) y "Extras con costo adicional" (lista editable de pares nombre+precio, ej. "+ queso — S/3", con botón "+ Agregar extra"). Toggle "En oferta" que despliega un selector "%"/"S/" y un campo numérico. Botones fijos abajo: "Guardar" (amarillo sólido, ancho completo) y "Eliminar producto" (rojo, con confirmación). Secciones separadas por líneas finas y subtítulos, nada de texto pequeño.

## 2. Importar carta desde CSV (vista previa y errores)

Modal o pantalla secundaria de tablet para importar la carta desde un archivo CSV, app de restaurante. Paso 1: zona de arrastrar-y-soltar un archivo CSV con botón "Seleccionar archivo", instrucción breve de las columnas esperadas (nombre, categoría, precio, IGV, estación). Paso 2 (tras subir): tabla de vista previa con las filas detectadas, columna extra a la izquierda con un ícono de estado por fila (✓ verde = válida, ⚠ rojo = error) y a la derecha de cada fila con error un texto corto del problema (ej. "precio vacío", "categoría desconocida"). Contador arriba: "24 filas válidas, 2 con error". Si hay errores, el botón principal "Confirmar importación" está deshabilitado (gris) y aparece un aviso: "Corrige los errores en tu archivo antes de importar — no se aplicará nada parcial". Botón secundario "Cancelar". Estilo consistente con un panel de administración serio (no lúdico): fondo `#F9FAFB`, botón "Confirmar importación" en amarillo `#FACC15` cuando está habilitado, filas con error levemente resaltadas en rojo pálido de fondo, tabla con buen contraste.

## 3. Toma de pedidos (caja / mesero)

Pantalla principal de toma de pedidos para tablet. Layout de 2 columnas: izquierda (65%) grid grande de productos con botones táctiles, organizados por categoría en pestañas horizontales arriba (Pollo a la brasa, Otros platos, Acompañamientos, Bebidas) más pestaña "Favoritos" y buscador. Cada botón muestra nombre y precio grande (ej. "Pollo entero — S/71", "Salchipapa — S/10"). Derecha (35%): el pedido en curso — selector de canal (Salón/Llevar/Delivery) como chips, campo "Mesa" o "Cliente" (buscar por DNI/teléfono, opcional), ítems agregados con cantidad (+/- grandes), nombre, precio y nota, línea de "Descuento" si aplica, total grande abajo en Bebas Neue. Botón "Enviar a cocina" (verde `#25D366`, ancho completo) al fondo. Si el canal es Delivery: campos de dirección/zona/teléfono y, si aplica, la promo "Pollo entero + Gaseosa 1,5L — S/77" como banner amarillo. Indicador de conexión pequeño arriba ("En línea"/"Sin conexión, reintentará"). Muy táctil, alto contraste, pensado para usarse rápido en hora pico, sin scroll excesivo.

## 4. Lista de pedidos del día

Pantalla de tablet con la lista de pedidos del día, app de restaurante. Barra superior con filtros rápidos tipo chip: por canal (Todos, Salón, Llevar, Delivery), por estado (Borrador, Enviado, En preparación, Listo, Entregado, Cerrado, Cancelado) y por pago (Pagado, Pendiente). Debajo, tabla o lista de tarjetas con cada pedido: número correlativo del día, hora, canal (con ícono), mesa o "Delivery"/"Llevar", total en soles, badge de estado con color (ej. gris=borrador, azul=enviado, naranja=en preparación, verde=listo/entregado, verde oscuro=cerrado, rojo=cancelado) y badge aparte de pago (verde "Pagado" / amarillo "Pendiente"). Al tocar una fila se abre el detalle (pantalla o panel lateral). Contador arriba a la derecha: "38 pedidos hoy · S/ 1,240 vendido" en Bebas Neue. Estilo: identidad visual real de Las Nieves (fondo `#F9FAFB`, chips de filtro activos en amarillo `#FACC15`), denso pero legible, pensado para que el encargado escanee rápido el estado de todo el salón.

## 5. Detalle de un pedido

Panel lateral deslizante (o pantalla secundaria) de tablet con el detalle de un pedido, app de restaurante. Encabezado: número de pedido, canal, hora de creación, estado actual como badge grande de color, usuario que lo tomó. Lista de ítems: cada uno con nombre, variante si aplica, cantidad, precio unitario copiado (no el precio actual de la carta), nota si tiene, y si es un combo, sus componentes indentados debajo con la estación de cada uno (horno/cocina/despacho) como etiqueta pequeña. Sección de totales: subtotal, descuento aplicado con su motivo, total final grande. Sección "Historial de cambios" como línea de tiempo vertical abajo: cada evento con hora, tipo (creado, confirmado, modificado, cancelado) y responsable — si fue una edición o cancelación con PIN, mostrar un pequeño ícono de candado junto al responsable. Botones de acción abajo según el estado (ej. "Cancelar pedido" en rojo si aún se puede, deshabilitado con tooltip si ya no). Total final en Bebas Neue, destacado. Estilo: identidad visual real de Las Nieves (fondo `#F9FAFB`, acentos amarillo/negro), claro, jerarquía visual fuerte entre "qué se vendió" y "qué pasó con el pedido".
