import { generarPruebasDeContrato } from '@myrest/events';
import {
  localCreado,
  rolActualizado,
  usuarioCreado,
  usuarioDesactivado,
  sesionIniciada,
  pinBloqueado,
} from './eventos.js';

generarPruebasDeContrato(localCreado);
generarPruebasDeContrato(rolActualizado);
generarPruebasDeContrato(usuarioCreado);
generarPruebasDeContrato(usuarioDesactivado);
generarPruebasDeContrato(sesionIniciada);
generarPruebasDeContrato(pinBloqueado);
