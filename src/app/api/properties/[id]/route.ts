import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { db, and, eq } from "@/db/query-builder";
import { properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { Property } from "@/db/schema";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const prop = await query<Property>(
      "SELECT TOP 1 * FROM properties WHERE id = @id AND owner_id = @ownerId",
      {
        id:      { value: id,              type: mssql.NVarChar },
        ownerId: { value: authUser.userId, type: mssql.NVarChar },
      }
    ).then(r => r[0] ?? null);

    if (!prop) return apiError("Property not found", 404);
    return apiResponse(prop);
  } catch (err) {
    console.error("Property GET error:", err);
    return apiError("Failed to fetch property", 500);
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { id } = await params;
    const body = await req.json();
    const { name, address, city, state, pincode, description, status } = body;

    if (status !== undefined && status !== "active" && status !== "archived") {
      return apiError("Invalid property status", 400);
    }

    // Only touch the fields that were sent, so archiving (status only) leaves the rest alone.
    // Required columns ignore null; description is nullable, so null or "" clears it.
    await db.update(properties)
      .set({
        name: name ?? undefined,
        address: address ?? undefined,
        city: city ?? undefined,
        state: state ?? undefined,
        pincode: pincode ?? undefined,
        description: description === undefined ? undefined : description || null,
        status,
        updatedAt: new Date(),
      })
      .where(and(eq(properties.id, id), eq(properties.ownerId, authUser.userId)));

    const prop = await query<Property>(
      "SELECT TOP 1 * FROM properties WHERE id = @id AND owner_id = @ownerId",
      {
        id:      { value: id,              type: mssql.NVarChar },
        ownerId: { value: authUser.userId, type: mssql.NVarChar },
      }
    ).then(r => r[0] ?? null);

    if (!prop) return apiError("Property not found", 404);
    return apiResponse(prop);
  } catch (err) {
    console.error("Property PUT error:", err);
    return apiError("Failed to update property", 500);
  }
}
