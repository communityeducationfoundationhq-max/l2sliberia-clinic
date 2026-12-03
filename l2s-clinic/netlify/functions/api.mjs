// Single Netlify Function that serves every /api/* request.
import { handle } from '../../server/router.js';

export default async (req, context) => handle(req, context);

export const config = {
  path: '/api/*',
};
