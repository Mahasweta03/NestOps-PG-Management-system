import { execute, mssql } from "@/db";

interface Message { title: string; body: string; link: string }
type OwnerPreference = "complaints" | "rent" | "kyc" | "visitors";

/** A notification must never make the action that caused it fail, so problems are only logged. */
async function send(recipients: string, id: string, message: Message) {
  try {
    await execute(
      `INSERT INTO notifications (id, user_id, title, body, link)
       SELECT LOWER(CONVERT(NVARCHAR(36), NEWID())), r.user_id, @title, @body, @link FROM (${recipients}) r`,
      {
        id:    { value: id,                         type: mssql.NVarChar },
        title: { value: message.title.slice(0, 255), type: mssql.NVarChar },
        body:  { value: message.body.slice(0, 500),  type: mssql.NVarChar },
        link:  { value: message.link,               type: mssql.NVarChar },
      }
    );
  } catch (err) {
    console.error("Notification error:", err);
  }
}

/** Tells a property's owner, unless they turned this kind off in Settings. */
export const notifyOwner = (propertyId: string, preference: OwnerPreference, message: Message) => send(
  `SELECT p.owner_id AS user_id FROM properties p
   LEFT JOIN notification_preferences n ON n.user_id = p.owner_id
   WHERE p.id = @id AND ISNULL(n.${preference}, 1) = 1`, propertyId, message);

export const notifyTenant = (tenantId: string, message: Message) =>
  send("SELECT user_id FROM tenants WHERE id = @id", tenantId, message);

export const notifyStaff = (propertyId: string, message: Message) =>
  send("SELECT user_id FROM staff WHERE property_id = @id", propertyId, message);

export const notifyUser = (userId: string, message: Message) =>
  send("SELECT id AS user_id FROM users WHERE id = @id", userId, message);

/** Tells the tenants and staff a notice is meant for: one property's, or all of the owner's. */
export async function notifyNotice(target: { propertyId: string | null; ownerId: string }, title: string) {
  const where = target.propertyId ? "p.id = @id" : "p.owner_id = @id";
  const id = target.propertyId ?? target.ownerId;
  const message = (role: string) => ({ title: "New notice", body: title, link: `/${role}/notices` });
  await send(`SELECT t.user_id FROM tenants t JOIN properties p ON p.id = t.property_id WHERE t.status <> 'moved_out' AND ${where}`, id, message("tenant"));
  await send(`SELECT s.user_id FROM staff s JOIN properties p ON p.id = s.property_id WHERE ${where}`, id, message("staff"));
}
