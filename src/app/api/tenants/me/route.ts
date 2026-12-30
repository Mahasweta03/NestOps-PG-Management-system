import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { tenants, users, properties, rooms, beds, kycDocuments, rentPayments, complaints, visitors, notices } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { updateRent } from "@/lib/rent";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, desc, and, gte } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Forbidden", 403);

    await updateRent();
    const [result] = await db.select({
      tenant: tenants,
      user: { id: users.id, name: tenants.name, email: users.email, phone: tenants.phone },
    }).from(tenants)
      .leftJoin(users, eq(tenants.userId, users.id))
      .where(eq(tenants.userId, authUser.userId));

    if (!result) return apiError("Tenant profile not found", 404);

    const { tenant } = result;

    const propertyInfo = tenant.propertyId
      ? await db.select().from(properties).where(eq(properties.id, tenant.propertyId))
      : [];
    const roomInfo = tenant.roomId
      ? await db.select().from(rooms).where(eq(rooms.id, tenant.roomId))
      : [];
    const bedInfo = tenant.bedId
      ? await db.select().from(beds).where(eq(beds.id, tenant.bedId))
      : [];

    const kycDocs = await db.select().from(kycDocuments).where(eq(kycDocuments.tenantId, tenant.id));

    const rentHistory = await db.select().from(rentPayments)
      .where(eq(rentPayments.tenantId, tenant.id))
      .orderBy(desc(rentPayments.dueDate))
      .limit(12);

    const openComplaints = await db.select().from(complaints)
      .where(and(eq(complaints.tenantId, tenant.id)));

    const upcomingVisitors = await db.select().from(visitors)
      .where(and(eq(visitors.tenantId, tenant.id)))
      .orderBy(desc(visitors.expectedDate))
      .limit(10);

    const noticeList = await db.select().from(notices)
      .where(
        tenant.propertyId
          ? eq(notices.propertyId, tenant.propertyId)
          : eq(notices.isGlobal, true)
      )
      .orderBy(desc(notices.publishDate))
      .limit(5);

    const kycVerified = kycDocs.filter(d => d.status === "verified").length;
    const pendingRent = rentHistory.find(r => r.status === "pending" || r.status === "overdue");

    return apiResponse({
      ...tenant,
      user: result.user,
      property: propertyInfo[0] || null,
      room: roomInfo[0] || null,
      bed: bedInfo[0] || null,
      kycDocuments: kycDocs,
      kycVerified,
      kycTotal: 4,
      rentHistory,
      pendingRent: pendingRent || null,
      complaints: openComplaints,
      visitors: upcomingVisitors,
      notices: noticeList,
    });
  } catch (err) {
    console.error("Tenant me GET error:", err);
    return apiError("Failed to fetch profile", 500);
  }
}
