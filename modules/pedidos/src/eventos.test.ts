import { generarPruebasDeContrato } from '@myrest/events';
import { pedidoCreado, pedidoConfirmado, pedidoModificado, pedidoCancelado } from './eventos.js';

generarPruebasDeContrato(pedidoCreado);
generarPruebasDeContrato(pedidoConfirmado);
generarPruebasDeContrato(pedidoModificado);
generarPruebasDeContrato(pedidoCancelado);
