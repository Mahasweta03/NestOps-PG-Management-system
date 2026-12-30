import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { MIN_PASSWORD_LENGTH } from "@/lib/utils";
import { randomInt } from "crypto";
import { query, mssql } from "@/db";

/** Never has a default: anyone who reads the code could use it to sign in as anybody. */
function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set. Add it to .env.local.");
  return secret;
}

const JWT_EXPIRES_IN = "7d";

export interface JWTPayload {
  userId: string;
  email: string;
  role: "owner" | "tenant" | "staff";
  name: string;
  /** users.session_version when this was issued. */
  version: number;
}

/** What is wrong with a new password, or null. bcrypt ignores everything after 72 bytes. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  return Buffer.byteLength(password) > 72 ? "Password is too long" : null;
}

/** SQL that is 1 for a tenant who moved out more than 30 days ago. Needs tenants joined as t. */
export const ACCESS_ENDED = `CAST(CASE WHEN t.status = 'moved_out'
  AND DATEADD(DAY, 30, ISNULL(t.move_out_date, t.updated_at)) < GETDATE() THEN 1 ELSE 0 END AS BIT)`;

export function signToken(payload: JWTPayload): string {
  return jwt.sign(payload, jwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

function verifyToken(token: string): JWTPayload | null {
  try {
    return jwt.verify(token, jwtSecret(), { algorithms: ["HS256"] }) as JWTPayload;
  } catch {
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

/** A random password without characters that are easily confused, such as 0/O and 1/l. */
export function generatePassword(length = 10): string {
  const characters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length }, () => characters[randomInt(characters.length)]).join("");
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function extractToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  const cookie = request.headers.get("Cookie");
  if (cookie) {
    const match = cookie.match(/nestops_token=([^;]+)/);
    if (match) return match[1];
  }
  return null;
}

/**
 * Who is making this request. Checked against the database every time, so a new password,
 * a changed role or a closed account takes effect at once instead of when the token expires.
 */
export async function getAuthUser(request: Request): Promise<JWTPayload | null> {
  const token = extractToken(request);
  const session = token && verifyToken(token);
  if (!session) return null;
  const [user] = await query<JWTPayload>(
    `SELECT u.id AS userId, u.email, u.role, u.session_version AS version, COALESCE(o.name, t.name, s.name) AS name
     FROM users u
     LEFT JOIN owners o ON o.user_id = u.id
     LEFT JOIN tenants t ON t.user_id = u.id
     LEFT JOIN staff s ON s.user_id = u.id
     WHERE u.id = @id AND u.is_active = 1 AND ${ACCESS_ENDED} = 0`,
    { id: { value: session.userId, type: mssql.NVarChar } }
  );
  return user && user.version === session.version ? user : null;
}
