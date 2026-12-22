import { generarPruebasDeContrato } from '@myrest/events';
import { localCreado, rolActualizado } from './eventos.js';

generarPruebasDeContrato(localCreado);
generarPruebasDeContrato(rolActualizado);
