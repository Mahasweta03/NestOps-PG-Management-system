import { NextRequest } from "next/server";
import { execute, mssql, query } from "@/db";
import { db } from "@/db/query-builder";
import { tenants, users, properties, rooms, beds, kycDocuments, rentPayments, complaints, visitors } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, desc } from "@/db/query-builder";
import { AllocationError, updateAllocation } from "@/lib/allocation";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;

    const [result] = await db.select({
      tenant: tenants,
      user: { id: users.id, name: tenants.name, email: users.email, phone: tenants.phone },
    }).from(tenants)
      .leftJoin(users, eq(tenants.userId, users.id))
      .where(eq(tenants.id, id));

    if (!result) return apiError("Tenant not found", 404);

    // Authorization: tenant can only see themselves
    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant || myTenant.id !== id) return apiError("Forbidden", 403);
    } else if (authUser.role === "owner") {
      const [property] = result.tenant.propertyId
        ? await db.select().from(properties).where(eq(properties.id, result.tenant.propertyId))
        : [];
      if (!property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);
    } else {
      return apiError("Forbidden", 403);
    }

    const propertyInfo = result.tenant.propertyId
      ? await db.select().from(properties).where(eq(properties.id, result.tenant.propertyId))
      : [];
    const roomInfo = result.tenant.roomId
      ? await db.select().from(rooms).where(eq(rooms.id, result.tenant.roomId))
      : [];
    const bedInfo = result.tenant.bedId
      ? await db.select().from(beds).where(eq(beds.id, result.tenant.bedId))
      : [];
    const kycDocs = await db.select().from(kycDocuments).where(eq(kycDocuments.tenantId, id));
    const rentHistory = await db.select().from(rentPayments)
      .where(eq(rentPayments.tenantId, id))
      .orderBy(desc(rentPayments.dueDate));
    const complaintList = await db.select().from(complaints).where(eq(complaints.tenantId, id));
    const visitorList = await db.select().from(visitors)
      .where(eq(visitors.tenantId, id))
      .orderBy(desc(visitors.expectedDate));

    return apiResponse({
      ...result.tenant,
      user: result.user,
      property: propertyInfo[0] || null,
      room: roomInfo[0] || null,
      bed: bedInfo[0] || null,
      kycDocuments: kycDocs,
      rentHistory,
      complaints: complaintList,
      visitors: visitorList,
    });
  } catch (err) {
    console.error("Tenant GET error:", err);
    return apiError("Failed to fetch tenant", 500);
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const body = await req.json();

    // Tenant can only update own profile fields
    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant || myTenant.id !== id) return apiError("Forbidden", 403);

      const { dateOfBirth, emergencyContactName, emergencyContactPhone, emergencyContactRelation } = body;
      await execute(
        `UPDATE tenants SET
          date_of_birth = @dateOfBirth,
          emergency_contact_name = @emergencyContactName,
          emergency_contact_phone = @emergencyContactPhone,
          emergency_contact_relation = @emergencyContactRelation,
          updated_at = GETDATE()
         WHERE id = @id AND user_id = @userId`,
        {
          id: { value: id, type: mssql.NVarChar },
          userId: { value: authUser.userId, type: mssql.NVarChar },
          dateOfBirth: { value: dateOfBirth || null, type: mssql.NVarChar },
          emergencyContactName: { value: emergencyContactName || null, type: mssql.NVarChar },
          emergencyContactPhone: { value: emergencyContactPhone || null, type: mssql.NVarChar },
          emergencyContactRelation: { value: emergencyContactRelation || null, type: mssql.NVarChar },
        }
      );

      const updated = await query(
        "SELECT TOP 1 * FROM tenants WHERE id = @id AND user_id = @userId",
        {
          id: { value: id, type: mssql.NVarChar },
          userId: { value: authUser.userId, type: mssql.NVarChar },
        }
      ).then(rows => rows[0]);

      // Update tenant profile name/phone
      if (body.name || body.phone) {
        await db.update(tenants)
          .set({ name: body.name, phone: body.phone, updatedAt: new Date() })
          .where(eq(tenants.id, id));
      }

      return apiResponse(updated);
    }

    // Owner can update allocation and status
    if (authUser.role === "owner") {
      return apiResponse(await updateAllocation(id, authUser.userId, body));
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    if (err instanceof AllocationError) return apiError(err.message, err.status);
    console.error("Tenant PUT error:", err);
    return apiError("Failed to update tenant", 500);
  }
}
