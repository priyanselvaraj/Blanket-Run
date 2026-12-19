import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "./errors";
import { issueSignedToken, type SessionRole } from "./session";

export type AuthUserRole = SessionRole;

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: AuthUserRole;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: AuthUserRole;
  createdAt: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __blanketRunUsers: Map<string, StoredUser> | undefined;
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(
  password: string,
  salt: string,
  expectedHex: string
): boolean {
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function makeSeedUser(
  id: string,
  name: string,
  email: string,
  password: string,
  role: AuthUserRole
): StoredUser {
  const salt = randomBytes(16).toString("hex");
  return {
    id,
    name,
    email: email.toLowerCase(),
    role,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };
}

function getUserMap(): Map<string, StoredUser> {
  if (!globalThis.__blanketRunUsers) {
    const map = new Map<string, StoredUser>();
    const rohan = makeSeedUser(
      "usr-rohan",
      "Rohan Verma",
      "rohan@blanketrun.in",
      "volunteer123",
      "volunteer"
    );
    const meera = makeSeedUser(
      "usr-meera",
      "Meera Nair",
      "meera@blanketrun.in",
      "coordinator123",
      "coordinator"
    );
    const admin = makeSeedUser(
      "usr-admin",
      "Vikram Rao",
      "admin@blanketrun.in",
      "admin1234",
      "admin"
    );
    map.set(rohan.email, rohan);
    map.set(meera.email, meera);
    map.set(admin.email, admin);
    globalThis.__blanketRunUsers = map;
  }
  return globalThis.__blanketRunUsers;
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function registerLocalUser(input: {
  name: string;
  email: string;
  password: string;
  role: AuthUserRole;
}): { user: PublicUser; token: string } {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const role = input.role;

  if (!name || name.length < 2 || name.length > 80) {
    throw new ValidationError("Full name must be between 2 and 80 characters.");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("Please enter a valid email address.");
  }
  if (!password || password.length < 6 || password.length > 128) {
    throw new ValidationError("Password must be between 6 and 128 characters.");
  }
  // Security: public registration may never self-assign ADMIN
  if (role !== "volunteer" && role !== "coordinator") {
    throw new ValidationError(
      "Self-registration supports 'volunteer' or 'coordinator' roles only."
    );
  }

  const users = getUserMap();
  if (users.has(email)) {
    throw new ConflictError(
      "An account with this email already exists.",
      undefined,
      { code: "EMAIL_EXISTS" }
    );
  }

  const salt = randomBytes(16).toString("hex");
  const user: StoredUser = {
    id: `usr-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`,
    name,
    email,
    role,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };

  users.set(email, user);
  const { token } = issueSignedToken({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    provider: "local",
  });

  return {
    user: toPublicUser(user),
    token,
  };
}

export function loginLocalUser(input: {
  email: string;
  password: string;
}): { user: PublicUser; token: string } {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new ValidationError("Email and password are required.");
  }

  const users = getUserMap();
  const user = users.get(email);
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    throw new UnauthorizedError("Invalid email or password.");
  }

  const { token } = issueSignedToken({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    provider: "local",
  });

  return {
    user: toPublicUser(user),
    token,
  };
}

export function issueDemoUserSession(
  role: AuthUserRole,
  customName?: string
): { user: PublicUser; token: string } {
  const defaults: Record<AuthUserRole, { id: string; name: string; email: string }> = {
    volunteer: {
      id: "usr-rohan",
      name: "Rohan Verma",
      email: "rohan@blanketrun.in",
    },
    coordinator: {
      id: "usr-meera",
      name: "Meera Nair",
      email: "meera@blanketrun.in",
    },
    admin: {
      id: "usr-admin",
      name: "Vikram Rao",
      email: "admin@blanketrun.in",
    },
  };

  const base = defaults[role] ?? defaults.volunteer;
  const name = (customName || "").trim() || base.name;
  const { token } = issueSignedToken({
    sub: base.id,
    name,
    email: base.email,
    role,
    provider: "demo",
  });

  return {
    user: {
      id: base.id,
      name,
      email: base.email,
      role,
      createdAt: new Date().toISOString(),
    },
    token,
  };
}

export function listLocalUsers(): PublicUser[] {
  return Array.from(getUserMap().values()).map(toPublicUser);
}

export function updateLocalUserRole(
  userId: string,
  role: AuthUserRole
): PublicUser {
  if (role !== "volunteer" && role !== "coordinator" && role !== "admin") {
    throw new ValidationError("Role must be volunteer, coordinator, or admin.");
  }
  const users = getUserMap();
  for (const user of users.values()) {
    if (user.id === userId) {
      user.role = role;
      return toPublicUser(user);
    }
  }
  throw new NotFoundError("User not found.");
}
