import { z } from 'zod';
import type { Page } from '@poseidon/core';
import { HttpError } from './errors.js';
import type { Route, RouteContext, RouteResult } from './handler.js';
import { jsonBody } from './http.js';

/** Un id mal formado se responde igual que uno inexistente. */
export function idParam({ params }: RouteContext): string {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw new HttpError(404, 'Recurso no encontrado');
  return id.data;
}

/** Id del usuario autenticado en la BD, para auditar quién creó el documento. */
export const usuarioId = ({ auth }: RouteContext): string => auth.usuarioId;

export const body = <S extends z.ZodType>(ctx: RouteContext, schema: S): z.output<S> => schema.parse(jsonBody(ctx.req));
export const query = <S extends z.ZodType>(ctx: RouteContext, schema: S): z.output<S> => schema.parse(ctx.req.query);

export const ok = (data: unknown): RouteResult => ({ status: 200, body: { data } });
export const creado = (data: unknown): RouteResult => ({ status: 201, body: { data } });
export const aceptado = (data: unknown): RouteResult => ({ status: 202, body: { data } });
export const paginado = <T>(page: Page<T>): RouteResult => ({ status: 200, body: page });

interface Maestro<C extends z.ZodType, E extends z.ZodType, F extends z.ZodType> {
  listar(filtros: z.output<F>): Promise<Page<unknown>>;
  obtener(id: string): Promise<unknown>;
  crear(datos: z.output<C>): Promise<unknown>;
  editar(id: string, cambios: z.output<E>): Promise<unknown>;
  desactivar(id: string): Promise<unknown>;
}

/** Las 5 rutas estándar de un maestro: consulta lee, despachador escribe, admin desactiva. */
export function rutasMaestro<C extends z.ZodType, E extends z.ZodType, F extends z.ZodType>(
  base: string,
  servicio: (ctx: RouteContext) => Maestro<C, E, F>,
  esquemas: { crear: C; editar: E; filtros: F },
): Route[] {
  return [
    { method: 'GET', path: base, rol: 'consulta', handle: async (c) => paginado(await servicio(c).listar(query(c, esquemas.filtros))) },
    { method: 'POST', path: base, rol: 'despachador', idempotent: true, handle: async (c) => creado(await servicio(c).crear(body(c, esquemas.crear))) },
    { method: 'GET', path: `${base}/{id}`, rol: 'consulta', handle: async (c) => ok(await servicio(c).obtener(idParam(c))) },
    { method: 'PUT', path: `${base}/{id}`, rol: 'despachador', handle: async (c) => ok(await servicio(c).editar(idParam(c), body(c, esquemas.editar))) },
    { method: 'DELETE', path: `${base}/{id}`, rol: 'admin', handle: async (c) => ok(await servicio(c).desactivar(idParam(c))) },
  ];
}
