export type UserRole = "volunteer" | "coordinator";

export interface AuthSession {
  actorId: string;
  email?: string;
  role: UserRole;
  provider: "demo" | "local" | "cognito";
  token: string;
  expiresAt?: number;
}

const SESSION_KEY = "blanket_run_auth_session_v1";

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
  const defaultName = role === "coordinator" ? "Meera Nair" : "Rohan Verma";
  const actorId = (customName || "").trim() || defaultName;
  return {
    actorId,
    role,
    provider: "demo",
    token: `demo-${role}:${actorId}`,
  };
}

export function readAuthSession(): AuthSession {
  if (typeof window === "undefined") {
    return createDemoSession("volunteer");
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthSession;
      if (
        parsed?.actorId &&
        (parsed.role === "volunteer" || parsed.role === "coordinator")
      ) {
        if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
          window.sessionStorage.removeItem(SESSION_KEY);
        } else {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return createDemoSession("volunteer");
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

export function signOutToDemo(): AuthSession {
  const fallback = createDemoSession("volunteer");
  return saveAuthSession(fallback);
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
    customRole === "coordinator" || groups.includes("coordinator")
      ? "coordinator"
      : "volunteer";
  const exp = typeof claims.exp === "number" ? claims.exp * 1000 : undefined;

  return {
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
  if (!cfg.enabled || !cfg.domain || !cfg.clientId || typeof window === "undefined") {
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
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as {
    user?: { name: string; email: string; role: UserRole };
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || "Sign-in failed.");
  }
  return saveAuthSession({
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
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    user?: { name: string; email: string; role: UserRole };
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || "Registration failed.");
  }
  return saveAuthSession({
    actorId: data.user.name,
    email: data.user.email,
    role: data.user.role,
    provider: "local",
    token: data.token,
  });
}

export function getAuthHeaders(session?: AuthSession | null): Record<string, string> {
  const active = session ?? readAuthSession();
  return {
    Authorization: `Bearer ${active.token}`,
    "X-Actor-Id": active.actorId,
    "X-Actor-Role": active.role,
  };
}
