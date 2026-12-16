# Lambda vehiculos (Poseidon)

API HTTP del maestro de **vehículos** (tractocamiones, camiones y remolques) y de su sincronización con el RNDC.
Función `poseidon-vehiculos-prod`, handler `index.handler`, detrás de la API existente `poseidon-api-prod` con el
autorizador JWT de Cognito. **Autocontenida**. **Publica en SQS** (cola del RNDC).

## Endpoints
| Método y ruta | Rol | Notas |
|---|---|---|
| `GET /v1/vehiculos` | consulta | `pageSize` y `pageNumber` obligatorios; filtros `placa`, `esRemolque`, `soatVenceAntes`, `activo`, `sincronizado` |
| `POST /v1/vehiculos` | despachador | exige `Idempotency-Key`; solo `placa` y `esRemolque` obligatorios |
| `GET /v1/vehiculos/{id}` | consulta | |
| `PUT /v1/vehiculos/{id}` | despachador | edición parcial; no cambia la placa |
| `DELETE /v1/vehiculos/{id}` | admin | baja lógica; 409 si está en un viaje o manifiesto abierto |
| `POST /v1/vehiculos/{id}/sincronizar` | despachador | **encola** el envío al RNDC (proceso 12); exige `Idempotency-Key` |

Contrato completo en `swagger.yaml` (OpenAPI 3.0.3).

## Reglas a tener en cuenta
- **Placa:** se recorta y se pasa a mayúsculas; formato `1 a 3 letras + 3 a 5 dígitos`; única por empresa.
- **Catálogos:** `configuracion`, `marca`, `linea`, `combustible`, `color` y `carroceria` se envían como *alias* del
  catálogo RNDC. **Mientras los catálogos estén vacíos, enviar cualquiera de ellos da 400.**
- **Para sincronizar con el RNDC** hacen falta: `configuracion`, `marca`, `anioFabricacion`, `pesoVacioKg`,
  `propietarioId`, `tenedorId` y `carroceria`; y si **no** es remolque, además `linea`, `combustible` y el SOAT completo.
  Si falta algo, `sincronizar` responde 409 con la lista de faltantes. Propietario y tenedor deben estar activos.
- `sincronizar` exige fila activa en `tenant_rndc_config` para el ambiente; sin ella responde 422.

## Qué necesita en AWS (además de lo común a las demás)
- Variable `RNDC_QUEUE_URL` y permiso `sqs:SendMessage` sobre la cola: los define el template a partir de `QueueName`
  (por defecto `poseidon-rndc-queue`, que **debe existir**).

## Estructura
```
vehiculos/
├── template.yaml        SAM: función, rol, logs, integración, 6 rutas en la API EXISTENTE y permiso SQS
├── samconfig.toml       parámetros de despliegue
├── swagger.yaml         CONTRATO OpenAPI (mantener al día)
├── package.json  tsconfig.json
├── postman/             colección y environment de pruebas
└── src/
    ├── handler/         index.ts (entrada) y controller.ts (RUTAS: aquí se agregan endpoints)
    ├── core/            vehiculos/service.ts (reglas, ESTADOS_VIAJE_ABIERTO, faltantes del RNDC), shared/
    ├── db/  aws/  api/shared/
```

## Despliegue
Requisitos: Node >= 20, **SAM CLI >= 1.175** (`nodejs22.x`), permisos de CloudFormation, Lambda, IAM, API Gateway,
Logs y S3, y la cola SQS creada.
```bash
cd lambdas-fuentes/vehiculos
npm install
sam validate --lint
sam build          # compila src/ con esbuild en cada despliegue
sam deploy         # muestra el changeset y pide confirmación
```

## Agregar un endpoint
1. Regla en `src/core/vehiculos/service.ts` (validaciones con zod).
2. Ruta en `routes` de `src/handler/controller.ts` (`{ method, path, rol, idempotent?, handle }`).
3. **Agregar la ruta en `template.yaml`** (recurso `AWS::ApiGatewayV2::Route`, explícita por método; no usar `ANY`:
   una ruta `ANY` con JWT atrapa el `OPTIONS` del preflight CORS y responde 401).
4. **Actualizar `swagger.yaml`**.
5. `npm run build`, luego `sam build && sam deploy`.

## Probar con Postman
Importar `postman/poseidon-vehiculos.postman_collection.json` y `postman/poseidon.postman_environment.json`. El token
(ID token de Cognito) se obtiene con <https://github.com/fernandoaguilar852/toool-token-poseidon>
(`node token.mjs <email> --refresh`); pegar el *refresh token* en `refreshToken`. Guardar en `vehiculoId` el id del
vehículo creado para las peticiones 4 a 7. **Los tokens son credenciales: no compartirlos ni subirlos al repositorio.**

## Notas
- **Código recuperado** del source map del bundle entregado. El bundle compilado desde `src/` responde igual que el
  original (26 casos contra la BD real, sin escrituras). No venían los archivos de **tipos** (`model.ts`, `schema.ts`):
  `src/db/schema.ts` es un reemplazo mínimo y no hay chequeo con `tsc`.
- Cada lambda lleva su copia de `api/ core/ db/ aws/`; considerar un paquete compartido más adelante.
