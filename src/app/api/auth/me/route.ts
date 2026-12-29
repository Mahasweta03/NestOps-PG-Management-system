import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { AuthUser, Tenant } from "@/db/schema";

export async function GET(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const user = await query<AuthUser>(
      `SELECT TOP 1 u.*, COALESCE(o.name, t.name, s.name) AS name,
        COALESCE(o.phone, t.phone, s.phone) AS phone
       FROM users u
       LEFT JOIN owners o ON o.user_id = u.id
       LEFT JOIN tenants t ON t.user_id = u.id
       LEFT JOIN staff s ON s.user_id = u.id
       WHERE u.id = @id`,
      { id: { value: authUser.userId, type: mssql.NVarChar } }
    ).then(r => r[0] ?? null);

    if (!user) return apiError("User not found", 404);
    if (!user.is_active) return apiError("Account is deactivated", 403);

    let tenantInfo: Tenant | null = null;
    if (user.role === "tenant") {
      tenantInfo = await query<Tenant>(
        "SELECT TOP 1 * FROM tenants WHERE user_id = @userId",
        { userId: { value: user.id, type: mssql.NVarChar } }
      ).then(r => r[0] ?? null);
    }

    const [workplace] = user.role === "staff"
      ? await query<{ name: string }>(
          "SELECT p.name FROM staff s JOIN properties p ON p.id = s.property_id WHERE s.user_id = @id",
          { id: { value: user.id, type: mssql.NVarChar } }
        )
      : [];

    return apiResponse({
      id:       user.id,
      name:     user.name,
      email:    user.email,
      phone:    user.phone,
      role:     user.role,
      tenantId: tenantInfo?.id ?? null,
      propertyName: user.role === "staff" ? workplace?.name ?? null : undefined,
    });
  } catch (err) {
    console.error("Me error:", err);
    return apiError("Failed to fetch user", 500);
  }
}

/** Owners and staff edit their own name and phone here; tenants use /api/tenants/[id]. */
export async function PUT(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role === "tenant") return apiError("Forbidden", 403);

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() || null : null;
    if (!name) return apiError("Name is required", 400);
    if (name.length > 255 || (phone && phone.length > 50)) return apiError("Name or phone is too long", 400);

    const result = await execute(
      `UPDATE ${authUser.role === "owner" ? "owners" : "staff"} SET name = @name, phone = @phone, updated_at = GETDATE() WHERE user_id = @id`,
      {
        id:    { value: authUser.userId, type: mssql.NVarChar },
        name:  { value: name,            type: mssql.NVarChar },
        phone: { value: phone,           type: mssql.NVarChar },
      }
    );
    if (!result.rowsAffected[0]) return apiError("User not found", 404);
    return apiResponse({ name, phone });
  } catch (err) {
    console.error("Me PUT error:", err);
    return apiError("Failed to update profile", 500);
  }
}
