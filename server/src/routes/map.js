import { Router } from 'express';
import { db } from '../db.js';
import { ok, fail } from '../utils.js';
import { MAP_SCHEMA, PERIODS, CATEGORIES, getClusters } from '../services/risk-map.js';
const router = Router();
db.exec(MAP_SCHEMA);
router.get('/clusters', (req, res) => {
  const period = String(req.query.period || '7d');
  const category = String(req.query.category || 'all');
  if (!PERIODS.includes(period) || (category !== 'all' && !CATEGORIES.includes(category))) return fail(res,400,'Invalid map filter.','INVALID_FILTER');
  res.set('Cache-Control','no-store');
  return ok(res, getClusters(db,period,category));
});
export default router;
