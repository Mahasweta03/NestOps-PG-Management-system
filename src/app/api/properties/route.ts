import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { Property, Room, Bed, Tenant } from "@/db/schema";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const props = await query<Property>(
      "SELECT * FROM properties WHERE owner_id = @ownerId",
      { ownerId: { value: authUser.userId, type: mssql.NVarChar } }
    );

    const enriched = await Promise.all(props.map(async (p) => {
      const roomList = await query<Room>(
        "SELECT * FROM rooms WHERE property_id = @pid",
        { pid: { value: p.id, type: mssql.NVarChar } }
      );

      let totalBeds = 0, occupiedBeds = 0;
      for (const r of roomList) {
        const bedList = await query<Bed>(
          "SELECT * FROM beds WHERE room_id = @rid",
          { rid: { value: r.id, type: mssql.NVarChar } }
        );
        totalBeds += bedList.length;
        occupiedBeds += bedList.filter(b => b.status === "occupied").length;
      }

      const tenantList = await query<Tenant>(
        "SELECT * FROM tenants WHERE property_id = @pid AND status = 'active'",
        { pid: { value: p.id, type: mssql.NVarChar } }
      );

      return {
        ...p,
        roomCount:     roomList.length,
        totalBeds,
        occupiedBeds,
        tenantCount:   tenantList.length,
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      };
    }));

    return apiResponse(enriched.map(toPropertyResponse));
  } catch (err) {
    console.error("Properties GET error:", err);
    return apiError("Failed to fetch properties", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const city = typeof body.city === "string" ? body.city.trim() : "";
    const state = typeof body.state === "string" ? body.state.trim() : "";
    const pincode = typeof body.pincode === "string" ? body.pincode.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : null;

    if (!name || !address || !city || !state || !pincode) {
      return apiError("Required fields missing", 400);
    }
    if (!/^\d{4,10}$/.test(pincode)) {
      return apiError("Pincode must contain 4 to 10 digits", 400);
    }
    if (name.length > 255 || address.length > 500 || city.length > 100 || state.length > 100 || pincode.length > 20 || (description?.length ?? 0) > 1000) {
      return apiError("One or more property fields exceed the allowed length", 400);
    }

    const id = crypto.randomUUID();
    // Keep profile repair and property creation atomic. OUTPUT returns the saved row,
    // so the API response is based on the values SQL Server actually persisted.
    const result = await execute(
      `SET XACT_ABORT ON;
       BEGIN TRY
         BEGIN TRANSACTION;

         IF NOT EXISTS (
           SELECT 1 FROM owners WITH (UPDLOCK, HOLDLOCK) WHERE user_id = @ownerId
         )
         BEGIN
           INSERT INTO owners (user_id, name, phone, created_at, updated_at)
           VALUES (@ownerId, @ownerName, NULL, GETDATE(), GETDATE());
         END;

         INSERT INTO properties (id, owner_id, name, address, city, state, pincode, description, status, created_at, updated_at)
         OUTPUT INSERTED.id,
                INSERTED.owner_id AS ownerId,
                INSERTED.name,
                INSERTED.address,
                INSERTED.city,
                INSERTED.state,
                INSERTED.pincode,
                INSERTED.description,
                INSERTED.status,
                INSERTED.created_at AS createdAt,
                INSERTED.updated_at AS updatedAt
         VALUES (@id, @ownerId, @name, @address, @city, @state, @pincode, @description, 'active', GETDATE(), GETDATE());

         COMMIT TRANSACTION;
       END TRY
       BEGIN CATCH
         IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
         THROW;
       END CATCH;`,
      {
        id:          { value: id,                  type: mssql.NVarChar },
        ownerId:     { value: authUser.userId,      type: mssql.NVarChar },
        ownerName:   { value: authUser.name || "Owner", type: mssql.NVarChar },
        name:        { value: name,                 type: mssql.NVarChar },
        address:     { value: address,              type: mssql.NVarChar },
        city:        { value: city,                 type: mssql.NVarChar },
        state:       { value: state,                type: mssql.NVarChar },
        pincode:     { value: pincode,              type: mssql.NVarChar },
        description: { value: description || null,  type: mssql.NVarChar },
      }
    );

    const prop = result.recordset[0] as Record<string, unknown> | undefined;
    if (!prop) throw new Error("Property insert completed without returning the saved row");

    return apiResponse(prop, 201);
  } catch (err) {
    console.error("Properties POST error:", err);
    const details = err instanceof Error ? err.message : "Unknown database error";
    return apiError(
      process.env.NODE_ENV === "development"
        ? `Failed to create property: ${details}`
        : "Failed to create property",
      500
    );
  }
}

function toPropertyResponse(property: Record<string, unknown>) {
  return {
    ...property,
    ownerId: property.ownerId ?? property.owner_id,
    createdAt: property.createdAt ?? property.created_at,
    updatedAt: property.updatedAt ?? property.updated_at,
  };
}
