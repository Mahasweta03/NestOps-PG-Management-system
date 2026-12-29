import { execute, query, mssql } from "@/db";
import { signToken } from "@/lib/auth";
import type { AuthUser, Tenant, UserRole } from "@/db/schema";

/** Someone tried to sign up for a role that is not open to the public. */
export class RegistrationClosed extends Error {}

/** Owners can only sign up while there is none, to set up a new system. */
export async function ownerExists() {
  return (await query("SELECT TOP 1 id FROM users WHERE role = 'owner'")).length > 0;
}

const text = (value: string | null) => ({ value, type: mssql.NVarChar });

export async function findAccount(column: "id" | "email" | "google_sub", value: string): Promise<(AuthUser & { google_sub: string | null }) | null> {
  const rows = await query<AuthUser & { google_sub: string | null }>(
    `SELECT TOP 1 u.*, COALESCE(o.name, t.name, s.name) AS name,
      COALESCE(o.phone, t.phone, s.phone) AS phone
     FROM users u
     LEFT JOIN owners o ON o.user_id = u.id
     LEFT JOIN tenants t ON t.user_id = u.id
     LEFT JOIN staff s ON s.user_id = u.id
     WHERE u.${column} = @value`,
    { value: text(value) }
  );
  return rows[0] ?? null;
}

/** Public sign-up: tenants, or the first owner. Staff are invited instead. Creates the user and profile together, or neither. */
export async function createAccount(data: { name: string; email: string; phone?: string | null; passwordHash: string; role: unknown; googleSub?: string }) {
  if (data.role === "staff") throw new RegistrationClosed("Staff accounts are by invitation. Ask the PG owner to invite you.");
  if (data.role !== "tenant" && data.role !== "owner") throw new RegistrationClosed("Invalid role");
  const id = crypto.randomUUID();
  const profile = data.role === "tenant"
    ? `INSERT INTO tenants (id, user_id, name, phone, status, created_at, updated_at)
       VALUES (@tenantId, @id, @name, @phone, 'pending', GETDATE(), GETDATE())`
    : `INSERT INTO owners (user_id, name, phone, created_at, updated_at)
       VALUES (@id, @name, @phone, GETDATE(), GETDATE())`;
  await execute(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     -- Locked, so two people cannot both become the first owner.
     IF @role = 'owner' AND EXISTS (SELECT 1 FROM users WITH (TABLOCKX, HOLDLOCK) WHERE role = 'owner')
       THROW 51010, 'An owner already exists', 1;
     INSERT INTO users (id, email, password_hash, role, google_sub, is_active, created_at, updated_at)
     VALUES (@id, @email, @passwordHash, @role, @googleSub, 1, GETDATE(), GETDATE());
     ${profile};
     COMMIT;`,
    {
      id: text(id),
      tenantId: text(crypto.randomUUID()),
      email: text(data.email),
      passwordHash: text(data.passwordHash),
      role: text(data.role),
      googleSub: text(data.googleSub ?? null),
      name: text(data.name),
      phone: text(data.phone || null),
    }
  ).catch(err => {
    throw err?.number === 51010 ? new RegistrationClosed("Owner sign-up is closed. Please register as a tenant.") : err;
  });
  const user = (await findAccount("id", id))!;
  const [tenant] = data.role === "tenant"
    ? await query<Tenant>("SELECT TOP 1 * FROM tenants WHERE user_id = @id", { id: text(id) })
    : [];
  return { ...session(user), tenant: tenant ?? null };
}

/** What the browser receives after signing in. */
export function session(user: AuthUser) {
  return {
    token: signToken({ userId: user.id, email: user.email, role: user.role, name: user.name }),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone },
  };
}
