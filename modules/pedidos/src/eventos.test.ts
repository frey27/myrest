import { generarPruebasDeContrato } from '@myrest/events';
import { pedidoCreado, pedidoConfirmado } from './eventos.js';

generarPruebasDeContrato(pedidoCreado);
generarPruebasDeContrato(pedidoConfirmado);
