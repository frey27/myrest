import { generarPruebasDeContrato } from '@myrest/events';
import { productoCreado, productoActualizado, productoAgotado, productoRepuesto } from './eventos.js';

generarPruebasDeContrato(productoCreado);
generarPruebasDeContrato(productoActualizado);
generarPruebasDeContrato(productoAgotado);
generarPruebasDeContrato(productoRepuesto);
