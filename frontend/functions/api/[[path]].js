/**
 * Cloudflare Pages Function: Same-Origin /api/* Reverse Proxy to Render Backend.
 * Keeps docera_session Strict SameSite cookies and CSRF checks working seamlessly
 * while Cloudflare serves all frontend assets and PDF.js workers from the edge CDN.
 */
export async function onRequest(context) {
  const { request, env } = context;
  const backendRaw = (env.BACKEND_URL || '').trim().replace(/\/+$/, '');

  if (!backendRaw) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'backend_not_configured',
          message: 'Set BACKEND_URL in Cloudflare Pages Environment Variables to your Render API URL.',
        },
      }),
      {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }

  let backendUrl;
  try {
    backendUrl = new URL(backendRaw);
  } catch {
    return new Response(
      JSON.stringify({
        error: {
          code: 'invalid_backend_url',
          message: 'BACKEND_URL is not a valid URL.',
        },
      }),
      {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }

  const incomingUrl = new URL(request.url);
  const reqOrigin = request.headers.get('origin');
  if (reqOrigin && reqOrigin !== incomingUrl.origin) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'origin_denied',
          message: 'Cross-site requests are not allowed.',
        },
      }),
      {
        status: 403,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }

  const targetUrl = `${backendUrl.origin}${incomingUrl.pathname}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('sec-fetch-site');
  if (reqOrigin) {
    headers.set('origin', backendUrl.origin);
  }
  headers.set('x-forwarded-host', incomingUrl.host);
  headers.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });

    const resHeaders = new Headers(upstream.headers);
    resHeaders.set('cache-control', 'no-store');

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: resHeaders,
    });
  } catch {
    return new Response(
      JSON.stringify({
        error: {
          code: 'upstream_unavailable',
          message: 'The PDF processing server is waking up or unreachable. Please wait a few seconds and retry.',
        },
      }),
      {
        status: 502,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }
}
