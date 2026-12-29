import { createHash, randomBytes } from "crypto";
import { execute, query, mssql } from "@/db";
import { sendMail } from "@/lib/mail";

const text = (value: string | null) => ({ value, type: mssql.NVarChar });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const escape = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Emails a one-use link that creates a staff account. Replaces this owner's earlier invite to the same address. */
export async function inviteStaff(invite: { name: string; email: string; ownerId: string; property: { id: string; name: string } }): Promise<"sent" | "wait"> {
  const token = randomBytes(32).toString("hex");
  const id = crypto.randomUUID();
  const saved = await query(
    `SET XACT_ABORT ON;
     SET NOCOUNT ON;
     BEGIN TRANSACTION;
     DECLARE @recent INT = (SELECT COUNT(*) FROM staff_invites i WITH (UPDLOCK, HOLDLOCK) JOIN properties p ON p.id = i.property_id
       WHERE i.email = @email AND p.owner_id = @ownerId AND i.created_at > DATEADD(MINUTE, -1, SYSUTCDATETIME()));
     IF @recent = 0
     BEGIN
       DELETE i FROM staff_invites i JOIN properties p ON p.id = i.property_id WHERE i.email = @email AND p.owner_id = @ownerId;
       INSERT INTO staff_invites (id, token_hash, email, name, property_id, expires_at)
       VALUES (@id, @hash, @email, @name, @propertyId, DATEADD(DAY, 7, SYSUTCDATETIME()));
     END
     COMMIT;
     SELECT id FROM staff_invites WHERE id = @id;`,
    { id: text(id), hash: text(hash(token)), email: text(invite.email), name: text(invite.name), propertyId: text(invite.property.id), ownerId: text(invite.ownerId) }
  );
  if (!saved.length) return "wait";

  // Built like the password reset link: address from configuration, token after "#".
  const link = `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/accept-invite#${token}`;
  try {
    await sendMail({
      to: invite.email,
      subject: "You're invited to join NestOps as staff",
      text: `Hello ${invite.name},\n\nYou've been invited to manage visitors for ${invite.property.name} on NestOps.\n\nCreate your account: ${link}\n\nThe link works once and expires in 7 days. If you weren't expecting this, ignore this email.`,
      html: `<p>Hello ${escape(invite.name)},</p>
<p>You've been invited to manage visitors for ${escape(invite.property.name)} on NestOps.</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;border-radius:8px;text-decoration:none">Create your account</a></p>
<p>The link works once and expires in 7 days. If you weren't expecting this, ignore this email.</p>`,
    });
  } catch (err) {
    await execute("DELETE FROM staff_invites WHERE id = @id", { id: text(id) });
    throw err;
  }
  return "sent";
}

export async function findInvite(token: string) {
  const [invite] = await query<{ name: string; email: string; propertyName: string }>(
    `SELECT i.name, i.email, p.name AS propertyName FROM staff_invites i JOIN properties p ON p.id = i.property_id
     WHERE i.token_hash = @hash AND i.expires_at > SYSUTCDATETIME()`, { hash: text(hash(token)) }
  );
  return invite ?? null;
}

/** Uses up the invite and creates the account together, or neither. False if the invite is no longer valid. */
export async function acceptInvite(data: { token: string; name: string; phone: string | null; passwordHash: string }): Promise<boolean> {
  const created = await query(
    `SET XACT_ABORT ON;
     SET NOCOUNT ON;
     DECLARE @used TABLE (email NVARCHAR(255), property_id NVARCHAR(36));
     BEGIN TRANSACTION;
     DELETE FROM staff_invites OUTPUT DELETED.email, DELETED.property_id INTO @used
       WHERE token_hash = @hash AND expires_at > SYSUTCDATETIME();
     INSERT INTO users (id, email, password_hash, role, is_active, created_at, updated_at)
       SELECT @id, email, @passwordHash, 'staff', 1, GETDATE(), GETDATE() FROM @used;
     INSERT INTO staff (user_id, name, phone, property_id, created_at, updated_at)
       SELECT @id, @name, @phone, property_id, GETDATE(), GETDATE() FROM @used;
     DELETE FROM staff_invites WHERE email IN (SELECT email FROM @used);
     COMMIT;
     SELECT email FROM @used;`,
    { id: text(crypto.randomUUID()), hash: text(hash(data.token)), name: text(data.name), phone: text(data.phone), passwordHash: text(data.passwordHash) }
  );
  return created.length > 0;
}
