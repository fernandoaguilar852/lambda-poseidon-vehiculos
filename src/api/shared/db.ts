import { conexion } from '@poseidon/aws';

export const getDb = conexion({ urlLocal: 'DATABASE_URL_APP', secretArn: 'DB_APP_SECRET_ARN' });
