import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { findAccount } from "@/lib/accounts";
import { AllocationError, optionalAmount, optionalDate, optionalId } from "@/lib/allocation";
import { getAuthUser } from "@/lib/auth";
import { cancelInvite, pendingInvites, sendInvite, validEmail } from "@/lib/invites";
import { apiResponse, apiError } from "@/lib/utils";

const text = (value: string | null) => ({ value, type: mssql.NVarChar });

/** Invites the owner's tenants have not accepted yet. */
export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    return apiResponse(await pendingInvites(authUser.userId, "tenant"));
  } catch (err) {
    console.error("Tenant invites GET error:", err);
    return apiError("Failed to load invites", 500);
  }
}

/** Invites a tenant to one of the owner's properties. Room, bed, rent and move-in date are optional. */
export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 255) return apiError("Name is required", 400);
    const email = validEmail(body.email);
    if (!email) return apiError("Enter a valid email address", 400);
    const allocation = {
      roomId: optionalId(body.roomId) ?? null,
      bedId: optionalId(body.bedId) ?? null,
      rentAmount: optionalAmount(body.rentAmount) ?? null,
      moveInDate: optionalDate(body.moveInDate, "move-in") ?? null,
    };

    const [property] = await query<{ id: string; name: string }>(
      "SELECT id, name FROM properties WHERE id = @id AND owner_id = @ownerId AND status = 'active'",
      { id: text(typeof body.propertyId === "string" ? body.propertyId : ""), ownerId: text(authUser.userId) }
    );
    if (!property) return apiError("Property not found", 404);
    if (allocation.roomId) {
      const [room] = await query("SELECT id FROM rooms WHERE id = @id AND property_id = @propertyId AND is_active = 1",
        { id: text(allocation.roomId), propertyId: text(property.id) });
      if (!room) return apiError("Room does not belong to the selected property", 400);
    }
    if (allocation.bedId) {
      const [bed] = await query<{ status: string }>("SELECT status FROM beds WHERE id = @id AND room_id = @roomId",
        { id: text(allocation.bedId), roomId: text(allocation.roomId) });
      if (!bed) return apiError("Bed does not belong to the selected room", 400);
      if (bed.status !== "available") return apiError("This bed is not available", 409);
    }

    if (await findAccount("email", email)) return apiError("This email already has an account", 409);
    const problem = await sendInvite({ role: "tenant", name, email, ownerId: authUser.userId, property, allocation });
    return problem ? apiError(problem.error, problem.status) : apiResponse({}, 201);
  } catch (err) {
    if (err instanceof AllocationError) return apiError(err.message, err.status);
    console.error("Tenant invite error:", err);
    return apiError("Could not send the invite. Please try again.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const id = new URL(req.url).searchParams.get("id") ?? "";
    return await cancelInvite(id, authUser.userId, "tenant") ? apiResponse({}) : apiError("Invite not found", 404);
  } catch (err) {
    console.error("Tenant invites DELETE error:", err);
    return apiError("Failed to cancel the invite", 500);
  }
}
