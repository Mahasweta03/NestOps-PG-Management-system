import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { tenants, users, properties, rooms, beds, kycDocuments, rentPayments } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc, or } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId");
    const status = url.searchParams.get("status");

    const ownerProps = await db.select({ id: properties.id }).from(properties)
      .where(eq(properties.ownerId, authUser.userId));
    const propIds = ownerProps.map(p => p.id);

    if (propertyId && !propIds.includes(propertyId)) {
      return apiError("Property not found", 404);
    }

    const conditions = propertyId
      ? [eq(tenants.propertyId, propertyId)]
      : [propIds.length > 0
        ? or(inArray(tenants.propertyId, propIds), eq(tenants.propertyId, null))
        : eq(tenants.propertyId, null)];
    if (status) conditions.push(eq(tenants.status, status as "pending" | "active" | "notice_period" | "moved_out"));

    const results = await db.select({
      tenant: tenants,
      user: { id: users.id, name: tenants.name, email: users.email, phone: tenants.phone },
    }).from(tenants)
      .leftJoin(users, eq(tenants.userId, users.id))
      .where(and(...conditions));

    const enriched = await Promise.all(results.map(async ({ tenant, user }) => {
      const propertyInfo = tenant.propertyId
        ? await db.select({ name: properties.name }).from(properties).where(eq(properties.id, tenant.propertyId))
        : [];
      const roomInfo = tenant.roomId
        ? await db.select({ roomNumber: rooms.roomNumber }).from(rooms).where(eq(rooms.id, tenant.roomId))
        : [];
      const bedInfo = tenant.bedId
        ? await db.select({ bedNumber: beds.bedNumber }).from(beds).where(eq(beds.id, tenant.bedId))
        : [];

      const kycDocs = await db.select().from(kycDocuments).where(eq(kycDocuments.tenantId, tenant.id));
      const kycVerified = kycDocs.filter(d => d.status === "verified").length;
      const kycStatus = kycDocs.length === 0 ? "not_uploaded"
        : kycDocs.every(d => d.status === "verified") ? "verified"
        : kycDocs.some(d => d.status === "rejected") ? "rejected"
        : "pending";

      const latestRent = await db.select().from(rentPayments)
        .where(eq(rentPayments.tenantId, tenant.id))
        .orderBy(desc(rentPayments.dueDate))
        .limit(1);

      return {
        ...tenant,
        user,
        propertyName: propertyInfo[0]?.name || "",
        roomNumber: roomInfo[0]?.roomNumber || "",
        bedNumber: bedInfo[0]?.bedNumber || null,
        kycStatus,
        kycVerified,
        kycTotal: kycDocs.length,
        rentStatus: latestRent[0]?.status || "pending",
      };
    }));

    return apiResponse(enriched.sort((a, b) => a.tenantNumber - b.tenantNumber));
  } catch (err) {
    console.error("Tenants GET error:", err);
    return apiError("Failed to fetch tenants", 500);
  }
}
