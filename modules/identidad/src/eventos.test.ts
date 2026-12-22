import { generarPruebasDeContrato } from '@myrest/events';
import { localCreado, rolActualizado, usuarioCreado, usuarioDesactivado } from './eventos.js';

generarPruebasDeContrato(localCreado);
generarPruebasDeContrato(rolActualizado);
generarPruebasDeContrato(usuarioCreado);
generarPruebasDeContrato(usuarioDesactivado);
