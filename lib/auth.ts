export type UserRole = "volunteer" | "coordinator" | "admin";

export interface AuthSession {
  id?: string;
  actorId: string;
  email?: string;
  role: UserRole;
  provider: "demo" | "local" | "cognito";
  token: string;
  expiresAt?: number;
}

const SESSION_KEY = "blanket_run_auth_session_v2";

export function getCognitoConfig() {
  const userPoolId = (process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || "").trim();
  const clientId = (process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || "").trim();
  const domain = (process.env.NEXT_PUBLIC_COGNITO_DOMAIN || "")
    .trim()
    .replace(/\/+$/, "");
  const region =
    (process.env.NEXT_PUBLIC_COGNITO_REGION || "").trim() ||
    (userPoolId.includes("_") ? userPoolId.split("_")[0] : "ap-south-1");

  const validPool =
    Boolean(userPoolId) && !userPoolId.includes("<your-cognito");

  return {
    enabled: validPool,
    userPoolId,
    clientId,
    domain,
    region,
  };
}

export function isCognitoEnabled(): boolean {
  return getCognitoConfig().enabled;
}

export function createDemoSession(
  role: UserRole,
  customName?: string
): AuthSession {
  const defaultNames: Record<UserRole, string> = {
    volunteer: "Rohan Verma",
    coordinator: "Meera Nair",
    admin: "Vikram Rao",
  };
  const actorId = (customName || "").trim() || defaultNames[role];
  return {
    actorId,
    role,
    provider: "demo",
    token: "",
  };
}

export function readAuthSession(): AuthSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthSession;
      if (
        parsed?.actorId &&
        (parsed.role === "volunteer" ||
          parsed.role === "coordinator" ||
          parsed.role === "admin")
      ) {
        if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
          window.sessionStorage.removeItem(SESSION_KEY);
          return null;
        }
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveAuthSession(session: AuthSession): AuthSession {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage errors
    }
  }
  return session;
}

export function clearAuthSession(): void {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export async function switchDemoRoleOnServer(
  role: UserRole,
  name?: string
): Promise<AuthSession> {
  const res = await fetch("/api/auth/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ role, name }),
  });
  const data = (await res.json()) as {
    user?: { id: string; name: string; email: string; role: UserRole };
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || "Could not initialize demo session.");
  }
  return saveAuthSession({
    id: data.user.id,
    actorId: data.user.name,
    email: data.user.email,
    role: data.user.role,
    provider: "demo",
    token: data.token,
  });
}

export async function fetchCurrentSessionFromServer(): Promise<AuthSession | null> {
  try {
    const existing = readAuthSession();
    const res = await fetch("/api/auth/me", {
      credentials: "include",
      headers: existing?.token
        ? { Authorization: `Bearer ${existing.token}` }
        : undefined,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      user?: {
        id: string;
        name: string;
        email: string;
        role: UserRole;
        provider: "local" | "demo" | "cognito";
        exp?: number;
      };
    };
    if (!data.user) return null;
    const next: AuthSession = {
      id: data.user.id,
      actorId: data.user.name,
      email: data.user.email,
      role: data.user.role,
      provider: data.user.provider,
      token: existing?.token || "",
      expiresAt: data.user.exp ? data.user.exp * 1000 : undefined,
    };
    return saveAuthSession(next);
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  clearAuthSession();
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  }).catch(() => {});
}

export function decodeJwtClaims(token: string): Record<string, unknown> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return {};
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function sessionFromCognitoIdToken(idToken: string): AuthSession {
  const claims = decodeJwtClaims(idToken);
  const actorId = String(
    claims.name ||
      claims["cognito:username"] ||
      claims.email ||
      claims.sub ||
      "Cognito User"
  );
  const groups = Array.isArray(claims["cognito:groups"])
    ? claims["cognito:groups"].map((g) => String(g).toLowerCase())
    : [];
  const customRole = String(claims["custom:role"] || "").toLowerCase();
  const role: UserRole =
    customRole === "admin" || groups.includes("admin")
      ? "admin"
      : customRole === "coordinator" || groups.includes("coordinator")
      ? "coordinator"
      : "volunteer";
  const exp = typeof claims.exp === "number" ? claims.exp * 1000 : undefined;

  return {
    id: claims.sub ? String(claims.sub) : undefined,
    actorId,
    email: claims.email ? String(claims.email) : undefined,
    role,
    provider: "cognito",
    token: idToken,
    expiresAt: exp,
  };
}

export function parseCognitoCallbackHash(): AuthSession | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash || !hash.includes("id_token=")) return null;
  const params = new URLSearchParams(hash.slice(1));
  const idToken = params.get("id_token");
  if (!idToken) return null;

  const session = saveAuthSession(sessionFromCognitoIdToken(idToken));
  try {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  } catch {
    // Ignore history error
  }
  return session;
}

export function buildCognitoHostedUiUrl(): string | null {
  const cfg = getCognitoConfig();
  if (
    !cfg.enabled ||
    !cfg.domain ||
    !cfg.clientId ||
    typeof window === "undefined"
  ) {
    return null;
  }
  const redirectUri = `${window.location.origin}/`;
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: "token",
    scope: "email openid profile",
    redirect_uri: redirectUri,
  });
  return `${cfg.domain}/login?${params.toString()}`;
}

export async function signInWithCognitoPassword(
  username: string,
  password: string
): Promise<AuthSession> {
  const cfg = getCognitoConfig();
  if (!cfg.enabled || !cfg.clientId) {
    throw new Error("Cognito Client ID is not configured.");
  }

  const endpoint = `https://cognito-idp.${cfg.region}.amazonaws.com/`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
    },
    body: JSON.stringify({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: cfg.clientId,
      AuthParameters: {
        USERNAME: username.trim(),
        PASSWORD: password,
      },
    }),
  });

  const data = (await res.json()) as {
    AuthenticationResult?: { IdToken?: string };
    message?: string;
  };
  if (!res.ok || !data.AuthenticationResult?.IdToken) {
    throw new Error(data.message || "Cognito sign-in failed.");
  }

  return saveAuthSession(
    sessionFromCognitoIdToken(data.AuthenticationResult.IdToken)
  );
}

export async function signUpWithCognito(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ userConfirmed: boolean }> {
  const cfg = getCognitoConfig();
  if (!cfg.enabled || !cfg.clientId) {
    throw new Error("Cognito Client ID is not configured.");
  }

  const endpoint = `https://cognito-idp.${cfg.region}.amazonaws.com/`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.SignUp",
    },
    body: JSON.stringify({
      ClientId: cfg.clientId,
      Username: input.email.trim().toLowerCase(),
      Password: input.password,
      UserAttributes: [
        { Name: "email", Value: input.email.trim().toLowerCase() },
        { Name: "name", Value: input.name.trim() },
        { Name: "custom:role", Value: input.role },
      ],
    }),
  });

  const data = (await res.json()) as {
    UserConfirmed?: boolean;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || "Cognito registration failed.");
  }
  return { userConfirmed: Boolean(data.UserConfirmed) };
}

export async function confirmCognitoSignUp(
  email: string,
  code: string
): Promise<void> {
  const cfg = getCognitoConfig();
  if (!cfg.enabled || !cfg.clientId) {
    throw new Error("Cognito Client ID is not configured.");
  }

  const endpoint = `https://cognito-idp.${cfg.region}.amazonaws.com/`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.ConfirmSignUp",
    },
    body: JSON.stringify({
      ClientId: cfg.clientId,
      Username: email.trim().toLowerCase(),
      ConfirmationCode: code.trim(),
    }),
  });

  const data = (await res.json()) as { message?: string };
  if (!res.ok) {
    throw new Error(data.message || "Confirmation code verification failed.");
  }
}

export async function loginLocalAccount(
  email: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as {
    user?: { id: string; name: string; email: string; role: UserRole };
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || "Sign-in failed.");
  }
  return saveAuthSession({
    id: data.user.id,
    actorId: data.user.name,
    email: data.user.email,
    role: data.user.role,
    provider: "local",
    token: data.token,
  });
}

export async function registerLocalAccount(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AuthSession> {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    user?: { id: string; name: string; email: string; role: UserRole };
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || "Registration failed.");
  }
  return saveAuthSession({
    id: data.user.id,
    actorId: data.user.name,
    email: data.user.email,
    role: data.user.role,
    provider: "local",
    token: data.token,
  });
}

export function getAuthHeaders(session?: AuthSession | null): Record<string, string> {
  const active = session ?? readAuthSession();
  if (!active) return {};
  const headers: Record<string, string> = {
    "X-Actor-Id": active.actorId,
  };
  if (active.token) {
    headers.Authorization = `Bearer ${active.token}`;
  }
  return headers;
}
