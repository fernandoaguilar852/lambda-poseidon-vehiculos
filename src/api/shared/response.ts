import type { APIGatewayProxyResult } from 'aws-lambda';

/** Formato de respuesta de la API base (headers / messageResponse / data | errors). */
export interface RequestMeta {
  messageUuid: string;
  requestAppId: string;
  requestDatetime: string;
}

const MENSAJES: Record<number, [string, string, string]> = {
  200: ['OK', 'Operación exitosa', 'La solicitud se procesó correctamente.'],
  201: ['CREATED', 'Recurso creado', 'El recurso se creó exitosamente.'],
  202: ['ACCEPTED', 'Solicitud aceptada', 'La solicitud quedó en cola de procesamiento.'],
  400: ['BAD_REQUEST', 'Solicitud incorrecta', 'Los datos enviados son inválidos o están mal formateados.'],
  401: ['UNAUTHORIZED', 'No autorizado', 'Debe autenticarse para acceder a este recurso.'],
  403: ['FORBIDDEN', 'Acceso denegado', 'No tiene permiso para esta operación.'],
  404: ['NOT_FOUND', 'Recurso no encontrado', 'El recurso solicitado no existe o no está disponible.'],
  409: ['CONFLICT', 'Conflicto de recursos', 'La operación genera un conflicto con el estado actual del recurso.'],
  422: ['UNPROCESSABLE_ENTITY', 'Regla de negocio no cumplida', 'La solicitud es válida pero no puede procesarse.'],
  500: ['INTERNAL_SERVER_ERROR', 'Error interno del servidor', 'Ha ocurrido un error inesperado.'],
};

const CORS = { 'content-type': 'application/json', 'access-control-allow-origin': '*' };

// El preflight (OPTIONS) y los orígenes permitidos los configura API Gateway (infraestructura).
export function respond(status: number, meta: RequestMeta, body?: object): APIGatewayProxyResult {
  const [httpStatusDesc, responseMessage, responseDetails] = MENSAJES[status] ?? ['ERROR', 'Error', 'Error'];
  return {
    statusCode: status,
    headers: CORS,
    body: JSON.stringify({
      headers: { httpStatusCode: status, httpStatusDesc, ...meta },
      messageResponse: { responseCode: String(status), responseMessage, responseDetails },
      ...body,
    }),
  };
}
