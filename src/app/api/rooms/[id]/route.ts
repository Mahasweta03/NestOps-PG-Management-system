import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { Room, Property } from "@/db/schema";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { id } = await params;
    const body = await req.json();
    const { roomNumber, floor, type, capacity, monthlyRent, description } = body;

    const room = await query<Room>(
      "SELECT TOP 1 * FROM rooms WHERE id = @id",
      { id: { value: id, type: mssql.NVarChar } }
    ).then(r => r[0] ?? null);
    if (!room) return apiError("Room not found", 404);

    const prop = await query<Property>(
      "SELECT TOP 1 * FROM properties WHERE id = @pid AND owner_id = @ownerId",
      {
        pid:     { value: room.property_id, type: mssql.NVarChar },
        ownerId: { value: authUser.userId,  type: mssql.NVarChar },
      }
    ).then(r => r[0] ?? null);
    if (!prop) return apiError("Forbidden", 403);

    await execute(
      `UPDATE rooms SET
        room_number  = COALESCE(@roomNumber, room_number),
        floor        = COALESCE(@floor, floor),
        type         = COALESCE(@type, type),
        capacity     = COALESCE(@capacity, capacity),
        monthly_rent = COALESCE(@monthlyRent, monthly_rent),
        description  = @description,
        updated_at   = GETDATE()
       WHERE id = @id`,
      {
        id:          { value: id,                             type: mssql.NVarChar },
        roomNumber:  { value: roomNumber   ?? null,           type: mssql.NVarChar },
        floor:       { value: floor        ?? null,           type: mssql.Int },
        type:        { value: type         ?? null,           type: mssql.NVarChar },
        capacity:    { value: capacity     ?? null,           type: mssql.Int },
        monthlyRent: { value: monthlyRent != null ? monthlyRent.toString() : null, type: mssql.Decimal },
        description: { value: description  ?? null,           type: mssql.NVarChar },
      }
    );

    const updated = await query<Room>(
      "SELECT TOP 1 * FROM rooms WHERE id = @id",
      { id: { value: id, type: mssql.NVarChar } }
    ).then(r => r[0]);
    return apiResponse(updated);
  } catch (err) {
    console.error("Room PUT error:", err);
    return apiError("Failed to update room", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { id } = await params;
    const room = await query<Room>(
      "SELECT TOP 1 * FROM rooms WHERE id = @id",
      { id: { value: id, type: mssql.NVarChar } }
    ).then(r => r[0] ?? null);
    if (!room) return apiError("Room not found", 404);

    const prop = await query<Property>(
      "SELECT TOP 1 * FROM properties WHERE id = @pid AND owner_id = @ownerId",
      {
        pid: { value: room.property_id, type: mssql.NVarChar },
        ownerId: { value: authUser.userId, type: mssql.NVarChar },
      }
    ).then(r => r[0] ?? null);
    if (!prop) return apiError("Forbidden", 403);

    await execute(
      "UPDATE rooms SET is_active = 0, updated_at = GETDATE() WHERE id = @id",
      { id: { value: id, type: mssql.NVarChar } }
    );
    return apiResponse({ message: "Room archived" });
  } catch (err) {
    return apiError("Failed to delete room", 500);
  }
}
