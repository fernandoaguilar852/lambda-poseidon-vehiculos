import { getDb } from '../api/shared/db.js';
import { createHandler } from '../api/shared/handler.js';
import { routes } from './controller.js';

export { routes };
export const handler = createHandler(routes, getDb);
