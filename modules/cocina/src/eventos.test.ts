import { generarPruebasDeContrato } from '@myrest/events';
import { rutaCocinaActualizada, itemCocinaEnPreparacion, itemCocinaListo } from './eventos.js';

generarPruebasDeContrato(rutaCocinaActualizada);
generarPruebasDeContrato(itemCocinaEnPreparacion);
generarPruebasDeContrato(itemCocinaListo);
