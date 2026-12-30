import { createHash, randomBytes } from "crypto";
import { execute, query, mssql } from "@/db";
import { mailConfigured, sendMail } from "@/lib/mail";

export type InviteRole = "staff" | "tenant";
export interface Allocation { roomId: string | null; bedId: string | null; rentAmount: string | null; moveInDate: Date | null }

// Makes sending and accepting invites take turns, so simultaneous ones cannot deadlock. Released with the transaction.
const TAKE_TURNS = `DECLARE @turn INT;
     EXEC @turn = sp_getapplock @Resource = 'nestops-invites', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
     IF @turn < 0 THROW 51020, 'Invites are busy', 1;`;

const text = (value: string | null) => ({ value, type: mssql.NVarChar });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const escape = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** The trimmed address, or null if it is not exactly one email address. */
export function validEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim() : "";
  return email.length <= 255 && /^[^\s@,;:<>"()]+@[^\s@,;:<>"()]+\.[^\s@,;:<>"()]+$/.test(email) ? email : null;
}

/** Emails a one-use link that creates an account. Replaces this owner's earlier invite to the same address. */
export async function sendInvite(invite: {
  role: InviteRole; name: string; email: string; ownerId: string; property: { id: string; name: string }; allocation?: Allocation;
}): Promise<{ error: string; status: number } | null> {
  if (!mailConfigured()) return { error: "Invite emails are not set up yet", status: 503 };
  const token = randomBytes(32).toString("hex");
  const id = crypto.randomUUID();
  const saved = await query(
    `SET XACT_ABORT ON;
     SET NOCOUNT ON;
     BEGIN TRANSACTION;
     ${TAKE_TURNS}
     DECLARE @recent INT = (SELECT COUNT(*) FROM invites i WITH (UPDLOCK, HOLDLOCK) JOIN properties p ON p.id = i.property_id
       WHERE i.email = @email AND p.owner_id = @ownerId AND i.created_at > DATEADD(MINUTE, -1, SYSUTCDATETIME()));
     IF @recent = 0
     BEGIN
       DELETE i FROM invites i JOIN properties p ON p.id = i.property_id WHERE i.email = @email AND p.owner_id = @ownerId;
       INSERT INTO invites (id, token_hash, email, name, property_id, expires_at, role, room_id, bed_id, rent_amount, move_in_date)
       VALUES (@id, @hash, @email, @name, @propertyId, DATEADD(DAY, 7, SYSUTCDATETIME()), @role, @roomId, @bedId, @rentAmount, @moveInDate);
     END
     COMMIT;
     SELECT id FROM invites WHERE id = @id;`,
    {
      id: text(id), hash: text(hash(token)), email: text(invite.email), name: text(invite.name), role: text(invite.role),
      propertyId: text(invite.property.id), ownerId: text(invite.ownerId),
      roomId: text(invite.allocation?.roomId ?? null), bedId: text(invite.allocation?.bedId ?? null),
      rentAmount: text(invite.allocation?.rentAmount ?? null),
      moveInDate: { value: invite.allocation?.moveInDate ?? null, type: mssql.DateTime2 },
    }
  );
  if (!saved.length) return { error: "An invite was just sent. Please wait a minute before sending another.", status: 429 };

  // Built like the password reset link: address from configuration, token after "#".
  const link = `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/accept-invite#${token}`;
  const tenant = invite.role === "tenant";
  const welcome = tenant ? `You've been invited to join ${invite.property.name} on NestOps.` : `You've been invited to manage visitors for ${invite.property.name} on NestOps.`;
  const note = "The link works once and expires in 7 days. It is only for you, so please don't share it. If you weren't expecting this, ignore this email.";
  try {
    await sendMail({
      to: invite.email,
      subject: tenant ? "You're invited to join NestOps" : "You're invited to join NestOps as staff",
      text: `Hello ${invite.name},\n\n${welcome}\n\nCreate your account: ${link}\n\n${note}`,
      html: `<p>Hello ${escape(invite.name)},</p>
<p>${escape(welcome)}</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;border-radius:8px;text-decoration:none">Create your account</a></p>
<p>${note}</p>`,
    });
  } catch (err) {
    await execute("DELETE FROM invites WHERE id = @id", { id: text(id) });
    throw err;
  }
  return null;
}

/** Invites for the owner's properties that nobody has accepted yet. */
export function pendingInvites(ownerId: string, role: InviteRole) {
  return query(
    `SELECT i.id, i.name, i.email, p.id AS propertyId, p.name AS propertyName, i.room_id AS roomId, i.bed_id AS bedId,
       i.rent_amount AS rentAmount, i.move_in_date AS moveInDate, r.room_number AS roomNumber, b.bed_number AS bedNumber,
       CAST(CASE WHEN i.expires_at > SYSUTCDATETIME() THEN 0 ELSE 1 END AS BIT) AS expired
     FROM invites i JOIN properties p ON p.id = i.property_id
     LEFT JOIN rooms r ON r.id = i.room_id
     LEFT JOIN beds b ON b.id = i.bed_id
     WHERE p.owner_id = @ownerId AND i.role = @role ORDER BY i.created_at DESC`,
    { ownerId: text(ownerId), role: text(role) }
  );
}

/** Cancels an invite, so its link stops working. False if the owner has no such invite. */
export async function cancelInvite(id: string, ownerId: string, role: InviteRole): Promise<boolean> {
  const deleted = await query(
    `DELETE i OUTPUT DELETED.id FROM invites i JOIN properties p ON p.id = i.property_id
     WHERE i.id = @id AND p.owner_id = @ownerId AND i.role = @role`,
    { id: text(id), ownerId: text(ownerId), role: text(role) }
  );
  return deleted.length > 0;
}

export async function findInvite(token: string) {
  const [invite] = await query<{ name: string; email: string; role: InviteRole; propertyName: string }>(
    `SELECT i.name, i.email, i.role, p.name AS propertyName FROM invites i JOIN properties p ON p.id = i.property_id
     WHERE i.token_hash = @hash AND i.expires_at > SYSUTCDATETIME()`, { hash: text(hash(token)) }
  );
  return invite ?? null;
}

/**
 * Uses up the invite and creates the account together, or neither. Null if the invite is no longer valid.
 * A tenant whose bed was given away meanwhile still joins, but without a bed.
 */
export async function acceptInvite(data: { token: string; name: string; phone: string | null; passwordHash: string }) {
  const [created] = await query<{ role: InviteRole; ownerId: string; bedTaken: boolean }>(
    `SET XACT_ABORT ON;
     SET NOCOUNT ON;
     DECLARE @used TABLE (email NVARCHAR(255), property_id NVARCHAR(36), role NVARCHAR(50),
       room_id NVARCHAR(36), bed_id NVARCHAR(36), rent_amount DECIMAL(10, 2), move_in_date DATETIME2);
     DECLARE @wanted NVARCHAR(36), @bed NVARCHAR(36);
     BEGIN TRANSACTION;
     ${TAKE_TURNS}
     DELETE FROM invites
       OUTPUT DELETED.email, DELETED.property_id, DELETED.role, DELETED.room_id, DELETED.bed_id, DELETED.rent_amount, DELETED.move_in_date INTO @used
       WHERE token_hash = @hash AND expires_at > SYSUTCDATETIME();
     INSERT INTO users (id, email, password_hash, role, is_active, created_at, updated_at)
       SELECT @id, email, @passwordHash, role, 1, GETDATE(), GETDATE() FROM @used;
     INSERT INTO staff (user_id, name, phone, property_id, created_at, updated_at)
       SELECT @id, @name, @phone, property_id, GETDATE(), GETDATE() FROM @used WHERE role = 'staff';

     SELECT @wanted = bed_id FROM @used WHERE role = 'tenant';
     SELECT @bed = b.id FROM beds b WITH (UPDLOCK, ROWLOCK) JOIN @used u ON u.bed_id = b.id AND u.room_id = b.room_id
       WHERE b.id = @wanted AND b.status = 'available';
     IF EXISTS (SELECT 1 FROM tenants WHERE bed_id = @bed) SET @bed = NULL;
     INSERT INTO tenants (id, user_id, name, phone, property_id, room_id, bed_id, rent_amount, move_in_date, status, created_at, updated_at)
       SELECT @tenantId, @id, @name, @phone, property_id, room_id, @bed, rent_amount, move_in_date,
         CASE WHEN @bed IS NULL THEN 'pending' ELSE 'active' END, GETDATE(), GETDATE()
       FROM @used WHERE role = 'tenant';
     UPDATE beds SET status = 'occupied', updated_at = GETDATE() WHERE id = @bed;

     DELETE FROM invites WHERE email IN (SELECT email FROM @used);
     COMMIT;
     SELECT u.role, p.owner_id AS ownerId, CAST(CASE WHEN @wanted IS NOT NULL AND @bed IS NULL THEN 1 ELSE 0 END AS BIT) AS bedTaken
       FROM @used u JOIN properties p ON p.id = u.property_id;`,
    {
      id: text(crypto.randomUUID()), tenantId: text(crypto.randomUUID()), hash: text(hash(data.token)),
      name: text(data.name), phone: text(data.phone), passwordHash: text(data.passwordHash),
    }
  );
  return created ?? null;
}
