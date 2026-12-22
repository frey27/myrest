import { generarPruebasDeContrato } from '@myrest/events';
import { productoCreado, productoActualizado } from './eventos.js';

generarPruebasDeContrato(productoCreado);
generarPruebasDeContrato(productoActualizado);
