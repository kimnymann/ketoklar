// Isolated test smoke check. No real mail, signup or webhook processing.
export default {
  async fetch(request, env) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    const reply = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers });
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') return reply({ error: 'Method not allowed' }, 405);
    if (path === '/') return reply({ service: 'KetoKlar Newsletter', mode: 'test', mailSending: false });
    if (path !== '/health') return reply({ error: 'Not found' }, 404);
    try {
      const row = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('subscribers','consent_versions','consent_events','action_tokens','issues','deliveries','webhook_events')"
      ).first();
      if (row?.n !== 7) return reply({ status: 'error', database: 'not ready', mailSending: false }, 503);
      return reply({ status: 'ok', database: 'ok', mailSending: false });
    } catch {
      return reply({ status: 'error', database: 'unavailable', mailSending: false }, 503);
    }
  }
};
