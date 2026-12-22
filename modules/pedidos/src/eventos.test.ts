import { generarPruebasDeContrato } from '@myrest/events';
import { pedidoCreado, pedidoConfirmado, pedidoModificado, pedidoCancelado, ventaForzadaRegistrada } from './eventos.js';

generarPruebasDeContrato(pedidoCreado);
generarPruebasDeContrato(pedidoConfirmado);
generarPruebasDeContrato(pedidoModificado);
generarPruebasDeContrato(pedidoCancelado);
generarPruebasDeContrato(ventaForzadaRegistrada);
