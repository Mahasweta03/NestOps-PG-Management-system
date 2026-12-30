import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { staffProperty } from "@/lib/staff";
import { apiResponse, apiError } from "@/lib/utils";
import type { Property, Room, Bed, Tenant, User } from "@/db/schema";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId");

    let roomList: Room[] = [];

    if (authUser.role === "owner") {
      const ownerProps = await query<Property>(
        "SELECT id FROM properties WHERE owner_id = @ownerId",
        { ownerId: { value: authUser.userId, type: mssql.NVarChar } }
      );
      if (ownerProps.length === 0) return apiResponse([]);
      if (propertyId && !ownerProps.some(property => property.id === propertyId)) {
        return apiError("Property not found", 404);
      }
      const propIds = ownerProps.map(p => p.id).map(id => `'${id.replace(/'/g, "''")}'`).join(",");

      if (propertyId) {
        roomList = await query<Room>(
          `SELECT * FROM rooms WHERE property_id = @pid AND is_active = 1`,
          { pid: { value: propertyId, type: mssql.NVarChar } }
        );
      } else {
        roomList = await query<Room>(
          `SELECT * FROM rooms WHERE property_id IN (${propIds}) AND is_active = 1`
        );
      }
    } else if (authUser.role === "tenant") {
      const tenant = await query<Tenant>(
        "SELECT TOP 1 * FROM tenants WHERE user_id = @uid",
        { uid: { value: authUser.userId, type: mssql.NVarChar } }
      ).then(r => r[0] ?? null);
      if (!tenant?.room_id) return apiResponse([]);
      roomList = await query<Room>(
        "SELECT * FROM rooms WHERE id = @rid",
        { rid: { value: tenant.room_id, type: mssql.NVarChar } }
      );
    } else {
      if (!propertyId || propertyId !== await staffProperty(authUser.userId)) return apiResponse([]);
      roomList = await query<Room>(
        "SELECT * FROM rooms WHERE property_id = @pid AND is_active = 1",
        { pid: { value: propertyId, type: mssql.NVarChar } }
      );
    }

    const enriched = await Promise.all(roomList.map(async (r) => {
      const bedList = await query<Bed>(
        "SELECT * FROM beds WHERE room_id = @rid",
        { rid: { value: r.id, type: mssql.NVarChar } }
      );

      const enrichedBeds = await Promise.all(bedList.map(async (b) => {
        interface TenantUser { id: string; name: string; phone: string | null; }
        const t = await query<TenantUser>(
          `SELECT TOP 1 t.id, t.name, t.phone
           FROM tenants t
           WHERE t.bed_id = @bid AND t.status = 'active'`,
          { bid: { value: b.id, type: mssql.NVarChar } }
        ).then(r => r[0] ?? null);
        return {
          id: b.id,
          bedNumber: b.bed_number,
          status: b.status,
          tenant: t,
        };
      }));

      const prop = await query<{ name: string }>(
        "SELECT TOP 1 name FROM properties WHERE id = @pid",
        { pid: { value: r.property_id, type: mssql.NVarChar } }
      ).then(r => r[0] ?? null);

      return {
        id:               r.id,
        propertyId:       r.property_id,
        roomNumber:       r.room_number,
        floor:            r.floor,
        type:             r.type,
        capacity:         r.capacity,
        monthlyRent:      r.monthly_rent,
        description:      r.description,
        isActive:         r.is_active,
        beds:             enrichedBeds,
        propertyName:     prop?.name ?? "",
        occupiedCount:    bedList.filter(b => b.status === "occupied").length,
        availableCount:   bedList.filter(b => b.status === "available").length,
        maintenanceCount: bedList.filter(b => b.status === "maintenance").length,
      };
    }));

    return apiResponse(enriched);
  } catch (err) {
    console.error("Rooms GET error:", err);
    return apiError("Failed to fetch rooms", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const { propertyId, roomNumber, floor, type, capacity, monthlyRent, description } = body;

    if (!propertyId || !roomNumber || !monthlyRent) {
      return apiError("Required fields missing", 400);
    }

    const normalizedCapacity = Number(capacity ?? 2);
    if (!Number.isInteger(normalizedCapacity) || normalizedCapacity < 1) {
      return apiError("Capacity must be a positive whole number", 400);
    }

    const prop = await query<Property>(
      "SELECT TOP 1 * FROM properties WHERE id = @pid AND owner_id = @ownerId",
      {
        pid:     { value: propertyId,      type: mssql.NVarChar },
        ownerId: { value: authUser.userId, type: mssql.NVarChar },
      }
    ).then(r => r[0] ?? null);
    if (!prop) return apiError("Property not found", 404);

    const roomId = crypto.randomUUID();
    await execute(
      `INSERT INTO rooms (id, property_id, room_number, floor, type, capacity, monthly_rent, description, is_active, created_at, updated_at)
       VALUES (@id, @propertyId, @roomNumber, @floor, @type, @capacity, @monthlyRent, @description, 1, GETDATE(), GETDATE())`,
      {
        id:          { value: roomId,                  type: mssql.NVarChar },
        propertyId:  { value: propertyId,              type: mssql.NVarChar },
        roomNumber:  { value: roomNumber,              type: mssql.NVarChar },
        floor:       { value: floor ?? 1,              type: mssql.Int },
        type:        { value: type ?? "double",        type: mssql.NVarChar },
        capacity:    { value: normalizedCapacity,     type: mssql.Int },
        monthlyRent: { value: monthlyRent.toString(),  type: mssql.Decimal },
        description: { value: description ?? null,     type: mssql.NVarChar },
      }
    );

    // Auto-create beds
    for (let i = 1; i <= normalizedCapacity; i++) {
        await execute(
          `INSERT INTO beds (id, room_id, bed_number, status, created_at, updated_at)
           VALUES (@id, @roomId, @bedNumber, 'available', GETDATE(), GETDATE())`,
          {
            id:        { value: crypto.randomUUID(), type: mssql.NVarChar },
            roomId:    { value: roomId,              type: mssql.NVarChar },
            bedNumber: { value: i,                   type: mssql.Int },
          }
        );
    }

    const room = await query<Room>(
      "SELECT TOP 1 * FROM rooms WHERE id = @id",
      { id: { value: roomId, type: mssql.NVarChar } }
    ).then(r => r[0]);

    return apiResponse(room, 201);
  } catch (err) {
    console.error("Rooms POST error:", err);
    return apiError("Failed to create room", 500);
  }
}
