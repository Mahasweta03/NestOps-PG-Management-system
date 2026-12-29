import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { findAccount } from "@/lib/accounts";
import { inviteStaff } from "@/lib/invites";
import { mailConfigured } from "@/lib/mail";
import { notifyUser } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";

const text = (value: string | null) => ({ value, type: mssql.NVarChar });

async function ownedProperty(propertyId: unknown, ownerId: string) {
  if (typeof propertyId !== "string") return null;
  const [property] = await query<{ id: string; name: string }>(
    "SELECT id, name FROM properties WHERE id = @id AND owner_id = @ownerId", { id: text(propertyId), ownerId: text(ownerId) }
  );
  return property ?? null;
}

const welcome = (userId: string, property: string) =>
  notifyUser(userId, { title: "You've been added to a property", body: `You now manage visitors for ${property}.`, link: "/staff/dashboard" });

/** The owner's staff. */
export async function GET(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    return apiResponse(await query(
      `SELECT u.id, s.name, s.phone, u.email, p.id AS propertyId, p.name AS propertyName
       FROM staff s JOIN users u ON u.id = s.user_id JOIN properties p ON p.id = s.property_id
       WHERE p.owner_id = @ownerId ORDER BY s.name`, { ownerId: text(authUser.userId) }
    ));
  } catch (err) {
    console.error("Staff GET error:", err);
    return apiError("Failed to load staff", 500);
  }
}

/** Emails an invite. Staff who already have an account and no property are added straight away. */
export async function POST(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const { name, email: address, propertyId } = await req.json();
    const email = typeof address === "string" ? address.trim() : "";
    if (email.length > 255 || !/^[^\s@,;:<>"()]+@[^\s@,;:<>"()]+\.[^\s@,;:<>"()]+$/.test(email)) return apiError("Enter a valid email address", 400);
    const property = await ownedProperty(propertyId, authUser.userId);
    if (!property) return apiError("Property not found", 404);

    const [added] = await query<{ user_id: string }>(
      `UPDATE s SET property_id = @propertyId, updated_at = GETDATE() OUTPUT INSERTED.user_id
       FROM staff s JOIN users u ON u.id = s.user_id
       WHERE u.email = @email AND u.role = 'staff' AND u.is_active = 1 AND s.property_id IS NULL`,
      { email: text(email), propertyId: text(property.id) }
    );
    if (added) {
      await welcome(added.user_id, property.name);
      return apiResponse({ invited: false }, 201);
    }

    // The same answer for every kind of account, so owners cannot look up each other's staff.
    if (await findAccount("email", email)) return apiError("This email already has an account that can't be added as staff", 409);
    if (typeof name !== "string" || !name.trim() || name.trim().length > 255) return apiError("Name is required", 400);
    if (!mailConfigured()) return apiError("Invite emails are not set up yet", 503);
    const result = await inviteStaff({ name: name.trim(), email, ownerId: authUser.userId, property });
    if (result === "wait") return apiError("An invite was just sent. Please wait a minute before sending another.", 429);
    return apiResponse({ invited: true }, 201);
  } catch (err) {
    console.error("Staff POST error:", err);
    return apiError("Could not send the invite. Please try again.", 500);
  }
}

/** Moves one of the owner's staff to another of their properties, or removes them (propertyId null). */
export async function PUT(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const { id, propertyId } = await req.json();
    const property = propertyId === null ? null : await ownedProperty(propertyId, authUser.userId);
    if (propertyId !== null && !property) return apiError("Property not found", 404);

    const [updated] = await query<{ user_id: string }>(
      `UPDATE s SET property_id = @propertyId, updated_at = GETDATE() OUTPUT INSERTED.user_id
       FROM staff s JOIN properties p ON p.id = s.property_id
       WHERE s.user_id = @id AND p.owner_id = @ownerId`,
      { id: text(String(id)), propertyId: text(property?.id ?? null), ownerId: text(authUser.userId) }
    );
    if (!updated) return apiError("Staff member not found", 404);
    if (property) await welcome(updated.user_id, property.name);
    return apiResponse({ id: updated.user_id });
  } catch (err) {
    console.error("Staff PUT error:", err);
    return apiError("Failed to update staff", 500);
  }
}
