import type { APIGatewayProxyResult } from 'aws-lambda';
import type { QueuePort, Repos } from '@poseidon/core';
import {
  crearRepos,
  guardarRespuestaIdempotente,
  reservarIdempotencia,
  withTenant,
  type Db,
  type Rol,
  type TenantTx,
} from '@poseidon/db';
import { autorizar, identidadDelEvento, type AuthContext } from './auth.js';
import { HttpError, toErrorResult } from './errors.js';
import { sha256, toRequest, type ApiEvent, type ApiRequest } from './http.js';
import { respond, type RequestMeta } from './response.js';
import { colaPorDefecto, ambienteRndc } from './queue.js';
import { matchRoute } from './router.js';

export interface RouteContext {
  trx: TenantTx;
  repos: Repos;
  auth: AuthContext;
  req: ApiRequest;
  params: Record<string, string>;
}

export interface RouteResult {
  status: 200 | 201 | 202;
  /** Se mezcla en la respuesta: `{ data }` o `{ data, pagination }`. */
  body?: object;
}

export interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Ej. `/v1/parametros/{id}` */
  path: string;
  rol: Exclude<Rol, 'conductor'>;
  /** POST que crea o radica: exige `Idempotency-Key`. */
  idempotent?: boolean;
  handle: (ctx: RouteContext) => Promise<RouteResult>;
}

/**
 * Middleware común de todas las Lambdas: ruta → identidad → headers → transacción del
 * tenant → usuario y rol → idempotencia → controller. Cada petición es una sola transacción.
 */
export function createHandler(routes: Route[], database: () => Promise<Db>, cola: () => QueuePort = colaPorDefecto) {
  return async (event: ApiEvent): Promise<APIGatewayProxyResult> => {
    const meta: RequestMeta = { messageUuid: '', requestAppId: '', requestDatetime: new Date().toISOString() };
    try {
      const req = toRequest(event);
      meta.messageUuid = req.headers['message-uuid'] ?? '';
      meta.requestAppId = req.headers['request-app-id'] ?? '';

      const match = matchRoute(routes, req.method, req.path);
      if (!match) throw new HttpError(404, 'Ruta no encontrada');
      const { route, params } = match;

      const identidad = identidadDelEvento(event);
      if (!meta.messageUuid || !meta.requestAppId) {
        throw new HttpError(400, 'Los encabezados message-uuid y request-app-id son obligatorios');
      }
      const idemKey = route.idempotent ? req.headers['idempotency-key'] : undefined;
      if (route.idempotent && (!idemKey || idemKey.length > 100)) {
        throw new HttpError(400, 'El encabezado Idempotency-Key es obligatorio (máximo 100 caracteres)');
      }

      const pendientes = new Set<string>();
      const result = await withTenant(await database(), identidad.tenantId, async (trx) => {
        const repos = crearRepos(trx, {
          tenantId: identidad.tenantId,
          ambiente: ambienteRndc(),
          alEncolar: (jobId) => pendientes.add(jobId),
        });
        const [usuario] = await repos.usuarios.find([{ campo: 'cognitoSub', op: 'eq', valor: identidad.sub }]);
        const auth = autorizar(identidad, usuario, route.rol);
        const run = () => route.handle({ trx, repos, auth, req, params });
        if (!idemKey) return run();

        const reserva = await reservarIdempotencia(trx, {
          tenantId: auth.tenantId,
          clave: idemKey,
          metodoRuta: `${req.method} ${req.path}`,
          requestHash: sha256(req.rawBody ?? ''),
        });
        if (reserva.estado === 'conflicto') {
          throw new HttpError(409, 'Idempotency-Key ya usada con una solicitud distinta');
        }
        if (reserva.estado === 'repetida') {
          return { status: reserva.respuesta.status as RouteResult['status'], body: reserva.respuesta.body as object };
        }
        const nuevo = await run();
        await guardarRespuestaIdempotente(trx, idemKey, { status: nuevo.status, body: nuevo.body });
        return nuevo;
      });

      // Se publica solo después del commit: el worker nunca ve un job que no existe.
      if (pendientes.size) await publicar(cola, identidad.tenantId, [...pendientes], meta.messageUuid);

      return respond(result.status, meta, result.body);
    } catch (error) {
      const { status, errors } = toErrorResult(error);
      const codigo = (error as { code?: unknown } | null)?.code;
      if (status < 500 && typeof codigo === 'string' && codigo.startsWith('22')) {
        // Puede ser un error de nuestro SQL: se deja rastro sin el mensaje, que repite el valor enviado.
        console.warn(JSON.stringify({ level: 'warn', messageUuid: meta.messageUuid, pgCode: codigo }));
      }
      if (status >= 500) {
        const e = error as Error;
        // Nunca registrar cuerpos ni encabezados.
        console.error(JSON.stringify({ level: 'error', messageUuid: meta.messageUuid, name: e.name, message: e.message, stack: e.stack }));
      }
      return respond(status, meta, { errors });
    }
  };
}

/** Si la cola falla, los documentos ya quedaron EN_COLA: se registra y el job queda por republicar. */
async function publicar(cola: () => QueuePort, tenantId: string, jobIds: string[], messageUuid: string): Promise<void> {
  try {
    await cola().publicar(jobIds.map((jobId) => ({ tenantId, jobId })));
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'error', origen: 'cola', messageUuid, jobIds, message: (error as Error).message }),
    );
  }
}
