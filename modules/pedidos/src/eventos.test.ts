import { generarPruebasDeContrato } from '@myrest/events';
import { pedidoCreado, pedidoConfirmado, pedidoModificado } from './eventos.js';

generarPruebasDeContrato(pedidoCreado);
generarPruebasDeContrato(pedidoConfirmado);
generarPruebasDeContrato(pedidoModificado);
