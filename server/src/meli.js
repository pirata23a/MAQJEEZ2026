// Integración con Mercado Libre: OAuth (authorization code + refresh) y llamadas a la API.
// Soporta múltiples cuentas de ML por empresa (company_id).
import { get, run } from "./db.js";

const APP_ID = process.env.ML_APP_ID || "";
const CLIENT_SECRET = process.env.ML_CLIENT_SECRET || "";
const REDIRECT_URI = process.env.ML_REDIRECT_URI || "https://madsjeez.com.ar/api/meli/callback";
const AUTH_HOST = process.env.ML_AUTH_HOST || "https://auth.mercadolibre.com.ar";
const API_HOST = process.env.ML_API_HOST || "https://api.mercadolibre.com";

export const meliConfigured = () => Boolean(APP_ID && CLIENT_SECRET);

// URL a la que mandamos al usuario para que autorice la cuenta.
export function authUrl(state) {
  const p = new URLSearchParams({
    response_type: "code",
    client_id: APP_ID,
    redirect_uri: REDIRECT_URI,
    state,
  });
  return `${AUTH_HOST}/authorization?${p.toString()}`;
}

// Intercambia el "code" del callback por tokens.
export async function exchangeCode(code) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: APP_ID,
    client_secret: CLIENT_SECRET,
    code,
    redirect_uri: REDIRECT_URI,
  });
  const r = await fetch(`${API_HOST}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message || data.error || "No se pudo obtener el token de ML");
  return data; // { access_token, refresh_token, expires_in, user_id, scope, ... }
}

// Renueva el access_token usando el refresh_token.
export async function refreshAccessToken(refreshToken) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: APP_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: refreshToken,
  });
  const r = await fetch(`${API_HOST}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message || data.error || "No se pudo refrescar el token de ML");
  return data;
}

// Devuelve un access_token válido para la cuenta (fila de ml_accounts), refrescando si vence pronto.
export async function validAccessToken(account) {
  const expMs = account.token_expires_at ? new Date(account.token_expires_at).getTime() : 0;
  // margen de 5 minutos
  if (account.access_token && expMs - Date.now() > 5 * 60 * 1000) return account.access_token;
  if (!account.refresh_token) throw new Error("La cuenta no tiene refresh_token; reconectala.");
  const t = await refreshAccessToken(account.refresh_token);
  const expiresAt = new Date(Date.now() + (t.expires_in || 21600) * 1000).toISOString();
  await run(
    "UPDATE ml_accounts SET access_token = ?, refresh_token = ?, token_expires_at = ? WHERE id = ?",
    [t.access_token, t.refresh_token || account.refresh_token, expiresAt, account.id],
  );
  return t.access_token;
}

// Llama a la API de ML con el token de la cuenta (auto-refresh). path empieza con "/".
export async function meliApi(accountId, path, { method = "GET", body } = {}) {
  const account = await get("SELECT * FROM ml_accounts WHERE id = ?", [accountId]);
  if (!account) throw new Error("Cuenta de ML no encontrada");
  const token = await validAccessToken(account);
  const r = await fetch(`${API_HOST}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error((data && (data.message || data.error)) || `Error ML ${r.status}`);
  return data;
}

// Datos del usuario dueño del token.
export async function getUserMe(accessToken) {
  const r = await fetch(`${API_HOST}/users/me`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message || "No se pudieron leer los datos de la cuenta de ML");
  return data; // { id, nickname, email, site_id, ... }
}
