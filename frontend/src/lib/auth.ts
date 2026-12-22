export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api";
/** The API's origin ("" when the API is served on the portal's own origin under /api). */
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");

/**
 * fetch() with the portal's bearer token. Every API route except sign-in, sign-up and the
 * POS licence calls requires it in production (the API answers 401 without it).
 */
export function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const token = getToken();
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

/**
 * A browser navigation (a link, a new tab, <a download>) cannot carry the bearer token, so
 * files are fetched through a SIGNED link: an authenticated, ownership-checked route
 * (`issuePath`, e.g. "/pos/download-url?licenseId=…") returns a URL valid 5 minutes for that
 * one file. The browser then downloads it itself (streamed to disk, never held in page memory).
 */
export async function signedDownloadUrl(issuePath: string): Promise<string> {
  const res = await authFetch(`${API_BASE_URL}${issuePath}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.data?.url) throw new Error(json?.error || "Téléchargement indisponible");
  // A published file (the generic POS installer) comes back as an absolute https URL.
  if (/^https:\/\//i.test(json.data.url)) return json.data.url;
  return `${API_ORIGIN}${json.data.url}`;
}

/** Issue a signed link (see signedDownloadUrl) and start the browser download. */
export async function openSignedDownload(issuePath: string): Promise<void> {
  const url = await signedDownloadUrl(issuePath);
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** A refusal of the API, with its code: the pages say it in the reader's language. */
export class AuthError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** The shortest password the server accepts (backend/utils/passwordPolicy.js). */
export const PASSWORD_MIN_LENGTH = 10;

/** What went wrong, translated when the code is known (`auth.errors.<code>`). */
export function authErrorText(t: (key: string, options?: Record<string, unknown>) => string, error: unknown): string {
  if (error instanceof AuthError) return t(`auth.errors.${error.code}`, { defaultValue: error.message, min: PASSWORD_MIN_LENGTH });
  return t("auth.errors.NETWORK");
}

async function authPost(path: string, body: unknown, fallback: string) {
  const res = await fetch(`${API_BASE_URL}/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(json?.error || json?.message || fallback, json?.code || `HTTP_${res.status}`);
  return json;
}

/** Ask for a reset link. The answer is the same whether or not the address has an account. */
export async function apiRequestPasswordReset(email: string): Promise<void> {
  await authPost("password-reset/request", { email }, "La demande n'a pas abouti");
}

/** Choose a new password with the link's one-time token. */
export async function apiConfirmPasswordReset(token: string, password: string): Promise<void> {
  await authPost("password-reset/confirm", { token, password }, "Lien invalide ou expiré");
}

/** Send the confirmation link again (same answer for every address). */
export async function apiResendVerification(email: string): Promise<void> {
  await authPost("resend-verification", { email }, "L'envoi n'a pas abouti");
}

const TOKEN_KEY = "authToken";
const USER_KEY = "authUser";
const CLIENT_KEY = "authClient";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
  role: string;
};

export type AuthClient = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
};

export type AuthSession = {
  token: string;
  user: AuthUser;
  client: AuthClient | null;
};

export function saveAuthSession({ token, user, client }: AuthSession): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (client) {
    localStorage.setItem(CLIENT_KEY, JSON.stringify(client));
  } else {
    localStorage.removeItem(CLIENT_KEY);
  }
  clearAccessModeIdentity();

  // Legacy mirror for existing pages that still read `localStorage.user`.
  // Always derived from real backend data, never a stale/fabricated profile.
  const legacyUser = {
    id: client?.id || user.id,
    name: client?.name || user.username,
    email: client?.email || user.email,
    companyName: client?.name || undefined,
  };
  localStorage.setItem("user", JSON.stringify(legacyUser));
  localStorage.setItem("isAuthenticated", "true");
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function getAuthUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function getAuthClient(): AuthClient | null {
  try {
    const raw = localStorage.getItem(CLIENT_KEY) || sessionStorage.getItem(CLIENT_KEY);
    return raw ? (JSON.parse(raw) as AuthClient) : null;
  } catch {
    return null;
  }
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

/**
 * Remove the AccessMode identity keys (currentUserId / currentUserName /
 * currentUserEmail / accessMode) plus the legacy mock `user` profile.
 * These must never survive between users.
 */
export function clearAccessModeIdentity(): void {
  for (const key of ["currentUserId", "currentUserName", "currentUserEmail", "accessMode", "user", "isAuthenticated"]) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
}

export function clearAuth(): void {
  for (const key of [TOKEN_KEY, USER_KEY, CLIENT_KEY]) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
  clearAccessModeIdentity();
}

export async function apiLogin(email: string, password: string): Promise<AuthSession> {
  // The portal keeps the token itself (bearer mode); the admin uses only the HttpOnly cookie.
  const json = await authPost("login", { email, password, tokenTransport: "bearer" }, "Échec de la connexion");
  const data = json?.data;
  if (!data?.token) {
    throw new Error("Réponse de connexion invalide (token manquant)");
  }
  return { token: data.token, user: data.user, client: data.client || null };
}

/** Changes the password. Every other session ends; this one goes on with the new token. */
export async function apiChangePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await authFetch(`${API_BASE_URL}/auth/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword, tokenTransport: "bearer" }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(json?.error || "Le mot de passe n'a pas été changé", json?.code || `HTTP_${res.status}`);
  if (json?.data?.token) localStorage.setItem(TOKEN_KEY, json.data.token);
}

export type PendingVerification = { pending: boolean; message: string };

/**
 * Sign-up never signs in: the account must confirm its e-mail first (the backend answers
 * 202 with the same message for every address, and never attaches to an existing client).
 */
export async function apiRegister(payload: {
  username: string;
  email: string;
  password: string;
  businessName?: string;
  phone?: string;
  address?: string;
  accountType?: "normal" | "business" | "reseller";
  /** The affiliate code of the person who sent this client (REFERRAL_UNKNOWN when it is nobody's). */
  referralCode?: string;
}): Promise<PendingVerification> {
  const json = await authPost("register", payload, "Échec de l'inscription");
  // pending: false only in local testing (DEV_SKIP_EMAIL_VERIFICATION): the account is already active.
  return { pending: json?.data?.pending !== false, message: json?.data?.message || "Vérifiez votre e-mail pour activer le compte." };
}

/** The client an invitation link is for (e-mail and business name), or an error. */
export async function apiGetInvite(token: string): Promise<{ email: string; clientName: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/invite?token=${encodeURIComponent(token)}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(json?.error || "Invitation invalide ou expirée", json?.code || `HTTP_${res.status}`);
  return json.data;
}

/** Create the portal account of an admin-created client from its one-time invitation. */
export async function apiAcceptInvite(payload: { token: string; username: string; password: string; referralCode?: string }): Promise<void> {
  await authPost("accept-invite", payload, "Invitation invalide ou expirée");
}
