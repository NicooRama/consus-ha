/**
 * Login con Spotify usando Authorization Code + PKCE: corre entero en el navegador, sin client secret ni backend.
 * Spotify redirige a `redirectUri()` con `?code=...&state=...`; `handleRedirect()` lo canjea por tokens al arrancar.
 */

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

const LS = {
  clientId: 'consus.spotify.clientId',
  tokens: 'consus.spotify.tokens',
  verifier: 'consus.spotify.pkceVerifier',
  state: 'consus.spotify.pkceState',
};

export const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-recently-played',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
].join(' ');

interface Tokens {
  access_token: string;
  refresh_token: string;
  /** epoch ms */
  expires_at: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

export function getClientId(): string {
  return localStorage.getItem(LS.clientId) || import.meta.env.VITE_SPOTIFY_CLIENT_ID || '';
}

export function setClientId(id: string) {
  if (id) localStorage.setItem(LS.clientId, id);
  else localStorage.removeItem(LS.clientId);
}

/** Tiene que coincidir exactamente con una Redirect URI registrada en el dashboard de Spotify. */
export function redirectUri(): string {
  return location.origin + import.meta.env.BASE_URL + 'spotify-callback';
}

/** Spotify no acepta `localhost` como redirect: hay que usar 127.0.0.1 (o HTTPS). */
export function redirectProblem(): string | null {
  if (location.hostname === 'localhost') return 'localhost';
  if (location.protocol !== 'https:' && !['127.0.0.1', '[::1]'].includes(location.hostname)) return 'insecure';
  return null;
}

function loadTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(LS.tokens);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function saveTokens(res: TokenResponse, previousRefresh?: string) {
  const t: Tokens = {
    access_token: res.access_token,
    refresh_token: res.refresh_token ?? previousRefresh ?? '',
    expires_at: Date.now() + res.expires_in * 1000,
  };
  localStorage.setItem(LS.tokens, JSON.stringify(t));
}

export function hasSession(): boolean {
  return !!loadTokens()?.refresh_token;
}

export function logout() {
  localStorage.removeItem(LS.tokens);
}

// ---------- PKCE ----------
function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(bytes = 64): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64url(a);
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export async function startLogin() {
  const clientId = getClientId();
  if (!clientId) throw new Error('Falta el Client ID de Spotify.');
  const verifier = randomString();
  const state = randomString(16);
  localStorage.setItem(LS.verifier, verifier);
  localStorage.setItem(LS.state, state);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: redirectUri(),
    state,
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  });
  location.assign(`${AUTH_URL}?${params}`);
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.error || `Spotify respondió ${res.status}`);
  return json as TokenResponse;
}

let redirectPromise: Promise<{ ok: true } | { ok: false; error: string } | null> | null = null;

/**
 * Si la URL trae la respuesta de Spotify (`?code=` / `?error=`), la procesa, limpia la URL y lleva a #/spotify.
 * Devuelve null si no había nada que procesar. Idempotente (StrictMode llama dos veces).
 */
export function handleRedirect() {
  redirectPromise ??= (async () => {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const error = params.get('error');
    const state = params.get('state');
    if (!code && !error) return null;

    const expected = localStorage.getItem(LS.state);
    const verifier = localStorage.getItem(LS.verifier);
    localStorage.removeItem(LS.state);
    localStorage.removeItem(LS.verifier);
    // Volvemos de /spotify-callback a la raíz de la app.
    history.replaceState(null, '', import.meta.env.BASE_URL + '#/spotify');

    if (error) return { ok: false as const, error: error === 'access_denied' ? 'Cancelaste el acceso a Spotify.' : error };
    if (!state || state !== expected || !verifier) return { ok: false as const, error: 'La respuesta de Spotify no coincide con el pedido. Probá de nuevo.' };
    try {
      const res = await tokenRequest({
        grant_type: 'authorization_code',
        code: code!,
        redirect_uri: redirectUri(),
        client_id: getClientId(),
        code_verifier: verifier,
      });
      saveTokens(res);
      return { ok: true as const };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  })();
  return redirectPromise;
}

let refreshing: Promise<string> | null = null;

/** Access token vigente; lo renueva con el refresh token si está por vencer. */
export async function getAccessToken(force = false): Promise<string> {
  const t = loadTokens();
  if (!t) throw new SessionExpiredError();
  if (!force && t.expires_at - 60_000 > Date.now()) return t.access_token;
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: getClientId() })
    .then((res) => {
      saveTokens(res, t.refresh_token);
      return res.access_token;
    })
    .catch((e) => {
      logout();
      throw new SessionExpiredError(e instanceof Error ? e.message : undefined);
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

export class SessionExpiredError extends Error {
  constructor(detail?: string) {
    super(`La sesión de Spotify venció. Volvé a conectarte.${detail ? ` (${detail})` : ''}`);
  }
}
