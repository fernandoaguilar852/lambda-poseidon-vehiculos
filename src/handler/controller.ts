import { crearVehiculoSchema, editarVehiculoSchema, filtrosVehiculoSchema, VehiculoService } from '@poseidon/core';
import { aceptado, idParam, ok, rutasMaestro } from '../api/shared/controller.js';
import type { Route, RouteContext } from '../api/shared/handler.js';

const servicio = ({ repos }: RouteContext) => new VehiculoService(repos);

export const routes: Route[] = [
  ...rutasMaestro('/v1/vehiculos', servicio, {
    crear: crearVehiculoSchema,
    editar: editarVehiculoSchema,
    filtros: filtrosVehiculoSchema,
  }),
  {
    method: 'POST',
    path: '/v1/vehiculos/{id}/sincronizar',
    rol: 'despachador',
    idempotent: true,
    handle: async (c) => {
      const r = await servicio(c).sincronizar(idParam(c));
      return r.estado === 'YA_SINCRONIZADO' ? ok(r) : aceptado(r);
    },
  },
];
