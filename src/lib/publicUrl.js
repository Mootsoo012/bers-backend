export const DEFAULT_PUBLIC_BASE_URL = "https://www.bers.mn";

/**
 * Origin used in stored upload URLs.
 * PUBLIC_BASE_URL wins when set. The scheme is always https, because the
 * app sits behind nginx and req.protocol is http.
 */
export function publicBaseUrl(env = process.env) {
  const raw = String(env.PUBLIC_BASE_URL ?? "").trim();
  if (!raw) return DEFAULT_PUBLIC_BASE_URL;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/^http:\/\//i, "https://").replace(/\/+$/, "");
}

export function uploadFileUrl(filename, env = process.env) {
  const safeName = String(filename || "").replace(/^\/+/, "");
  return `${publicBaseUrl(env)}/uploads/${safeName}`;
}
