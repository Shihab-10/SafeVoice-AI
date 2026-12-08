// Vercel evaluates this configuration at deployment time. No API keys are exposed.
const raw = process.env.SAFEVOICE_API_ORIGIN?.trim();
if (!raw) throw new Error('Set SAFEVOICE_API_ORIGIN in Vercel to the HTTPS backend URL before deploying.');
const backend = new URL(raw);
if (backend.protocol !== 'https:' || backend.username || backend.password || backend.pathname !== '/' || backend.search || backend.hash) {
  throw new Error('SAFEVOICE_API_ORIGIN must be a plain HTTPS origin, with no path or credentials.');
}
export const config = {
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: `${backend.origin}/api/:path*` },
    { source: '/health', destination: `${backend.origin}/health` },
    { source: '/(.*)', destination: '/index.html' },
  ],
  headers: [
    { source: '/(.*)', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Content-Type-Options', value: 'nosniff' }] },
    { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
  ],
};
