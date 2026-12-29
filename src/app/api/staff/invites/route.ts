import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

/** Invites the owner's staff have not accepted yet. */
export async function GET(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    return apiResponse(await query(
      `SELECT i.id, i.name, i.email, p.id AS propertyId, p.name AS propertyName,
         CAST(CASE WHEN i.expires_at > SYSUTCDATETIME() THEN 0 ELSE 1 END AS BIT) AS expired
       FROM staff_invites i JOIN properties p ON p.id = i.property_id
       WHERE p.owner_id = @ownerId ORDER BY i.created_at DESC`,
      { ownerId: { value: authUser.userId, type: mssql.NVarChar } }
    ));
  } catch (err) {
    console.error("Staff invites GET error:", err);
    return apiError("Failed to load invites", 500);
  }
}

/** Cancels an invite, so its link stops working. */
export async function DELETE(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const deleted = await query(
      `DELETE i OUTPUT DELETED.id FROM staff_invites i JOIN properties p ON p.id = i.property_id
       WHERE i.id = @id AND p.owner_id = @ownerId`,
      {
        id:      { value: new URL(req.url).searchParams.get("id") ?? "", type: mssql.NVarChar },
        ownerId: { value: authUser.userId, type: mssql.NVarChar },
      }
    );
    return deleted.length ? apiResponse({}) : apiError("Invite not found", 404);
  } catch (err) {
    console.error("Staff invites DELETE error:", err);
    return apiError("Failed to cancel the invite", 500);
  }
}
