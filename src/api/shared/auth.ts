import type { Rol } from '@poseidon/db';
import { HttpError } from './errors.js';
import type { ApiEvent } from './http.js';

/** Lo que se toma del token: a qué empresa pertenece y quién es. */
export interface Identidad {
  tenantId: string;
  /** Identificador del usuario en Cognito. */
  sub: string;
}

/** Identidad ya cruzada con la tabla `usuario`, que es quien manda sobre el rol y el estado. */
export interface AuthContext extends Identidad {
  usuarioId: string;
  rol: Rol;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIVEL: Record<Rol, number> = { conductor: 0, consulta: 1, despachador: 2, admin: 3 };

/**
 * Lee los claims que API Gateway ya validó (autorizador JWT de Cognito, D1). La Lambda no verifica
 * firmas: debe quedar siempre detrás del autorizador. El tenant sale SOLO de aquí.
 */
export function identidadDelEvento(event: ApiEvent): Identidad {
  const authorizer = event.requestContext.authorizer;
  const claims = authorizer?.jwt?.claims ?? authorizer?.claims;
  const tenantId = claims?.['custom:tenant_id'];
  const sub = claims?.['sub'];
  if (typeof tenantId !== 'string' || !UUID_RE.test(tenantId) || typeof sub !== 'string' || !sub) {
    throw new HttpError(401, 'Token ausente o sin los datos requeridos');
  }
  return { tenantId, sub };
}

/** Exige usuario registrado y activo en el tenant, y que su rol alcance. `conductor` no entra al MVP. */
export function autorizar(
  identidad: Identidad,
  usuario: { id: string; rol: string; activo: boolean } | undefined,
  minimo: Exclude<Rol, 'conductor'>,
): AuthContext {
  if (!usuario || !usuario.activo) throw new HttpError(403, 'Usuario no registrado o inactivo');
  const rol = usuario.rol as Rol;
  if (!Object.hasOwn(NIVEL, rol) || NIVEL[rol] < NIVEL[minimo]) {
    throw new HttpError(403, 'Su rol no permite esta operación');
  }
  return { ...identidad, usuarioId: usuario.id, rol };
}
