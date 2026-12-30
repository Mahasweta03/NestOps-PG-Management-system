import { execute, query, mssql } from "@/db";
import { ACCESS_ENDED, signToken } from "@/lib/auth";
import type { AuthUser } from "@/db/schema";

export const INVITE_ONLY = "Accounts are by invitation. Please ask your PG owner to invite you.";

/** Someone tried to sign up on a system that already has its owner. */
export class RegistrationClosed extends Error {}

/** Owners can only sign up while there is none, to set up a new system. */
export async function ownerExists() {
  return (await query("SELECT TOP 1 id FROM users WHERE role = 'owner'")).length > 0;
}

const text = (value: string | null) => ({ value, type: mssql.NVarChar });

export async function findAccount(column: "id" | "email", value: string): Promise<AuthUser | null> {
  const rows = await query<AuthUser>(
    `SELECT TOP 1 u.*, COALESCE(o.name, t.name, s.name) AS name,
      COALESCE(o.phone, t.phone, s.phone) AS phone, ${ACCESS_ENDED} AS access_ended
     FROM users u
     LEFT JOIN owners o ON o.user_id = u.id
     LEFT JOIN tenants t ON t.user_id = u.id
     LEFT JOIN staff s ON s.user_id = u.id
     WHERE u.${column} = @value`,
    { value: text(value) }
  );
  return rows[0] ?? null;
}

/** Why this account may not sign in, or null. Only tell someone who has proved the account is theirs. */
export function accessProblem(user: AuthUser): string | null {
  if (!user.is_active) return "Account is deactivated";
  return user.access_ended ? "Your access ended 30 days after you moved out. Please contact your PG owner." : null;
}

/** Sets up a new system with its first owner. Everyone else is invited. Creates the user and profile together, or neither. */
export async function createOwner(data: { name: string; email: string; phone?: string | null; passwordHash: string }) {
  const id = crypto.randomUUID();
  await execute(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     -- Locked, so two people cannot both become the first owner.
     IF EXISTS (SELECT 1 FROM users WITH (TABLOCKX, HOLDLOCK) WHERE role = 'owner')
       THROW 51010, 'An owner already exists', 1;
     INSERT INTO users (id, email, password_hash, role, is_active, created_at, updated_at)
     VALUES (@id, @email, @passwordHash, 'owner', 1, GETDATE(), GETDATE());
     INSERT INTO owners (user_id, name, phone, created_at, updated_at)
     VALUES (@id, @name, @phone, GETDATE(), GETDATE());
     COMMIT;`,
    {
      id: text(id),
      email: text(data.email),
      passwordHash: text(data.passwordHash),
      name: text(data.name),
      phone: text(data.phone || null),
    }
  ).catch(err => {
    throw err?.number === 51010 ? new RegistrationClosed(INVITE_ONLY) : err;
  });
  return session((await findAccount("id", id))!);
}

/** What the browser receives after signing in. */
export function session(user: AuthUser) {
  return {
    token: signToken({ userId: user.id, email: user.email, role: user.role, name: user.name, version: user.session_version }),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone },
  };
}
