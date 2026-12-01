const baseUrl = (process.argv[2] || 'http://localhost:3001').replace(/\/$/, '');
const checks = [
  ['GET', '/health', 200],
  ['GET', '/entitlements/me', 401],
  ['POST', '/analyze', 401],
  ['GET', '/search?q=banana', 401],
  ['POST', '/detect-restaurant', 401],
  ['POST', '/scrape-menu', 401],
  ['POST', '/read-label', 401],
];

(async () => {
  let failed = 0;
  for (const [method, path, expected] of checks) {
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method, signal: AbortSignal.timeout(15000),
        ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
      });
      const body = await response.json();
      const ok = response.status === expected && (path !== '/health' || body.status === 'ok');
      if (!ok) failed++;
      console.log(`${ok ? 'PASS' : 'FAIL'} ${method} ${path}: ${response.status} (expected ${expected})`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${method} ${path}: ${error.message}`);
    }
  }
  console.log(`${checks.length - failed}/${checks.length} checks passed; no AI requests authorized.`);
  process.exitCode = failed ? 1 : 0;
})();
