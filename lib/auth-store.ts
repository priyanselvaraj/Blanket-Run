import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ConflictError, ValidationError } from "./errors";

export type AuthUserRole = "volunteer" | "coordinator";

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

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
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
    map.set(rohan.email, rohan);
    map.set(meera.email, meera);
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

function createSessionToken(user: StoredUser): string {
  return `local-${user.role}:${user.id}:${Buffer.from(user.email).toString("base64url")}`;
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

  if (!name || name.length < 2) {
    throw new ValidationError("Full name must be at least 2 characters.");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("Please enter a valid email address.");
  }
  if (!password || password.length < 6) {
    throw new ValidationError("Password must be at least 6 characters.");
  }
  if (role !== "volunteer" && role !== "coordinator") {
    throw new ValidationError("Role must be 'volunteer' or 'coordinator'.");
  }

  const users = getUserMap();
  if (users.has(email)) {
    throw new ConflictError("An account with this email already exists.", undefined, {
      code: "EMAIL_EXISTS",
    });
  }

  const salt = randomBytes(16).toString("hex");
  const user: StoredUser = {
    id: `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    email,
    role,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };

  users.set(email, user);
  return {
    user: toPublicUser(user),
    token: createSessionToken(user),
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
    throw new ValidationError("Invalid email or password.");
  }

  return {
    user: toPublicUser(user),
    token: createSessionToken(user),
  };
}
