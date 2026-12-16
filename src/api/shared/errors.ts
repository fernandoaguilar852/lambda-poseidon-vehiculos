import { DomainError } from '@poseidon/core';
import { ZodError } from 'zod';

export interface ErrorItem {
  errorCode: string;
  errorDetail: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const DOMINIO = { validacion: 400, no_encontrado: 404, conflicto: 409, regla: 422 } as const;

// Códigos de PostgreSQL → mensaje genérico (nunca se devuelve el detalle de la BD al cliente).
const PG: Record<string, [number, string]> = {
  '23505': [409, 'Ya existe un registro con esos datos'],
  '23503': [400, 'El registro relacionado no existe'],
  '23502': [400, 'Falta un campo obligatorio'],
  '23514': [400, 'Un valor no cumple las restricciones del campo'],
};

export function toErrorResult(error: unknown): { status: number; errors: ErrorItem[] } {
  const one = (status: number, errorDetail: string) => ({
    status,
    errors: [{ errorCode: String(status), errorDetail }],
  });
  if (error instanceof HttpError) return one(error.status, error.message);
  if (error instanceof DomainError) return one(DOMINIO[error.kind], error.message);
  if (error instanceof ZodError) {
    return {
      status: 400,
      errors: error.issues.map((i) => ({
        errorCode: '400',
        errorDetail: i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message,
      })),
    };
  }
  const code = (error as { code?: unknown } | null)?.code;
  const pg = typeof code === 'string' ? PG[code] : undefined;
  if (pg) return one(...pg);
  // Clase 22 (dato inválido): texto con NUL, fecha o número fuera de rango, formato no admitido.
  if (typeof code === 'string' && code.startsWith('22')) {
    return one(400, 'Un valor está fuera de rango o tiene un formato no admitido');
  }
  return one(500, 'Ha ocurrido un error inesperado. Intente nuevamente.');
}
