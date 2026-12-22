/**
 * Request guards shared by the API routes.
 *
 * The API has no server-side session: who the user is lives in the browser.
 * These guards do not change that. They close the two cheapest ways to abuse
 * it from outside: another website driving the user's browser, and error
 * bodies that describe the server to whoever asks.
 */

/**
 * True when a browser sent this request from another site. Without the check,
 * any page the user has open could POST to /api/db/reset or /api/db/sync for
 * them: neither needs a cookie, a header or a JSON content type.
 *
 * Callers that are not browsers (curl, Playwright's `request` fixture, a
 * server) send neither header and are let through.
 */
export function isCrossSiteRequest(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  // "none" is a request the user started themselves (address bar, bookmark).
  if (site) return site !== 'same-origin' && site !== 'none';
  const origin = request.headers.get('origin');
  if (!origin) return false;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function crossSiteResponse(): Response {
  return Response.json({ error: 'Permintaan lintas situs ditolak.' }, { status: 403 });
}

/**
 * A 5xx for the client and the real error for the server log. Driver messages
 * name hosts, users and file paths, so they stay out of the response body.
 */
export function failure(message: string, error: unknown, status = 500): Response {
  console.error(`[api] ${message}`, error);
  return Response.json({ error: message }, { status });
}
