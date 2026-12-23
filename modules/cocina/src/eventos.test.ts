import { generarPruebasDeContrato } from '@myrest/events';
import { rutaCocinaActualizada, itemCocinaEnPreparacion, itemCocinaListo, itemCocinaDevuelto } from './eventos.js';

generarPruebasDeContrato(rutaCocinaActualizada);
generarPruebasDeContrato(itemCocinaEnPreparacion);
generarPruebasDeContrato(itemCocinaListo);
generarPruebasDeContrato(itemCocinaDevuelto);
