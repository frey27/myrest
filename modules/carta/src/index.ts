export { productoCreado, contenidoProductoCreado, productoActualizado, contenidoProductoActualizado } from './eventos.js';
export {
  crearCategoria,
  editarCategoria,
  desactivarCategoria,
  listarCategorias,
  type DatosNuevaCategoria,
  type Categoria,
} from './categorias.js';
export {
  crearProducto,
  actualizarProducto,
  obtenerProducto,
  ProductoInvalidoError,
  type DatosNuevoProducto,
  type ProductoDetalle,
  type Descuento,
  type TipoDescuento,
} from './productos.js';
