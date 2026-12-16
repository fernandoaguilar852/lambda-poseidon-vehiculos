import { createHash } from 'node:crypto';
import { HttpError } from './errors.js';

/**
 * Evento de API Gateway en cualquiera de sus dos formatos: REST (el que usa la API base) o HTTP API.
 * Este archivo y auth.ts son los únicos que conocen la diferencia.
 */
export interface ApiEvent {
  headers?: Record<string, string | undefined> | null;
  queryStringParameters?: Record<string, string | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
  // REST
  httpMethod?: string;
  path?: string;
  // HTTP API
  rawPath?: string;
  requestContext: {
    http?: { method: string };
    authorizer?: { claims?: Record<string, unknown>; jwt?: { claims?: Record<string, unknown> } } | null;
  };
}

export interface ApiRequest {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
  rawBody: string | null;
}

export function toRequest(event: ApiEvent): ApiRequest {
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(event.headers ?? {})) headers[k.toLowerCase()] = v;
  const rawBody =
    event.body && event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : (event.body ?? null);
  return {
    method: (event.requestContext.http?.method ?? event.httpMethod ?? '').toUpperCase(),
    path: (event.rawPath ?? event.path ?? '').replace(/\/+$/, ''),
    headers,
    query: event.queryStringParameters ?? {},
    rawBody,
  };
}

export function jsonBody(req: ApiRequest): unknown {
  if (!req.rawBody) throw new HttpError(400, 'El cuerpo de la solicitud es obligatorio');
  try {
    return JSON.parse(req.rawBody);
  } catch {
    throw new HttpError(400, 'El cuerpo de la solicitud no es JSON válido');
  }
}

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
