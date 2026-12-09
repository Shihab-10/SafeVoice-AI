// Fixed 0.02-degree grid. No raw GPS coordinates are persisted.
export const GRID = 0.02;
export const PERIODS = ['7d', '30d', 'all'];
export const CATEGORIES = ['Harassment', 'Street harassment', 'Verbal harassment', 'Unsafe transport', 'Stalking', 'Online harassment', 'Physical threat', 'Other safety concern'];
export const MAP_SCHEMA = `CREATE TABLE IF NOT EXISTS report_map_cells (
  report_id TEXT PRIMARY KEY REFERENCES incident_reports(id) ON DELETE CASCADE,
  lat_cell INTEGER NOT NULL CHECK(typeof(lat_cell) = 'integer' AND lat_cell >= -4250 AND lat_cell < 4250),
  lng_cell INTEGER NOT NULL CHECK(typeof(lng_cell) = 'integer' AND lng_cell >= -9000 AND lng_cell < 9000)
);
CREATE INDEX IF NOT EXISTS idx_report_map_cell ON report_map_cells(lat_cell,lng_cell);`;
export function parseCell(lat, lng) {
  if ((lat === undefined || lat === '') && (lng === undefined || lng === '')) return null;
  if (typeof lat !== 'string' || typeof lng !== 'string' || !/^-?\d{1,4}$/.test(lat) || !/^-?\d{1,4}$/.test(lng)) throw new Error('Choose a valid approximate map area.');
  const y = Number(lat), x = Number(lng);
  if (y < -4250 || y >= 4250 || x < -9000 || x >= 9000) throw new Error('Choose a valid approximate map area.');
  return { y, x };
}
export function storeCell(db, reportId, cell) {
  if (cell) db.prepare('INSERT INTO report_map_cells(report_id,lat_cell,lng_cell) VALUES(?,?,?)').run(reportId,cell.y,cell.x);
}
export function getClusters(db, period, category) {
  if (!PERIODS.includes(period) || (category !== 'all' && !CATEGORIES.includes(category))) throw new Error('Invalid map filter.');
  const params = [];
  let where = "r.status = 'verified' AND r.owner_user_id IS NOT NULL";
  if (period !== 'all') { where += " AND datetime(r.created_at) >= datetime('now', ?)"; params.push(period === '7d' ? '-7 days' : '-30 days'); }
  if (category !== 'all') { where += ' AND r.category = ?'; params.push(category); }
  const rows = db.prepare(`SELECT c.lat_cell AS y, c.lng_cell AS x, COUNT(DISTINCT r.owner_user_id) AS n
    FROM report_map_cells c JOIN incident_reports r ON r.id = c.report_id
    WHERE ${where} GROUP BY c.lat_cell,c.lng_cell HAVING COUNT(DISTINCT r.owner_user_id) >= 3
    ORDER BY n DESC, y, x LIMIT 300`).all(...params);
  // Bands of distinct reporting accounts, not a risk score or precise report counts.
  return { period, category, gridDegrees: GRID, clusters: rows.map(({y,x,n}) => ({
    id: `${y}:${x}`, y, x, band: n <= 5 ? '3–5' : n <= 10 ? '6–10' : '11+', level: n <= 5 ? 1 : n <= 10 ? 2 : 3
  })) };
}
