import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { complaints, tenants, users, properties, rooms } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { notifyOwner } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId");
    const status = url.searchParams.get("status");

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant) return apiError("Tenant not found", 404);

      const comps = await db.select().from(complaints)
        .where(eq(complaints.tenantId, myTenant.id))
        .orderBy(desc(complaints.createdAt));
      return apiResponse(comps);
    }

    if (authUser.role === "owner") {
      const ownerProps = await db.select({ id: properties.id }).from(properties)
        .where(eq(properties.ownerId, authUser.userId));
      const propIds = ownerProps.map(p => p.id);
      if (propIds.length === 0) return apiResponse([]);

      const conditions = [inArray(complaints.propertyId, propIds)];
      if (propertyId) conditions.push(eq(complaints.propertyId, propertyId));
      if (status) conditions.push(eq(complaints.status, status as any));

      const comps = await db.select({
        complaint: complaints,
        tenantUser: { name: tenants.name },
        room: { roomNumber: rooms.roomNumber },
        property: { name: properties.name },
      }).from(complaints)
        .leftJoin(tenants, eq(complaints.tenantId, tenants.id))
        .leftJoin(users, eq(tenants.userId, users.id))
        .leftJoin(rooms, eq(complaints.roomId, rooms.id))
        .leftJoin(properties, eq(complaints.propertyId, properties.id))
        .where(and(...conditions))
        .orderBy(desc(complaints.createdAt));

      return apiResponse(comps.map(c => ({
        ...c.complaint,
        tenantName: c.tenantUser?.name || "",
        roomNumber: c.room?.roomNumber || "",
        propertyName: c.property?.name || "",
      })));
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("Complaints GET error:", err);
    return apiError("Failed to fetch complaints", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Only tenants can create complaints", 403);

    const body = await req.json();
    const { category, priority, title, description } = body;

    if (!category || !title || !description) {
      return apiError("Category, title, and description are required", 400);
    }

    const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
    if (!myTenant || !myTenant.propertyId) {
      return apiError("Tenant not fully registered", 400);
    }

    const [complaint] = await db.insert(complaints).values({
      tenantId: myTenant.id,
      propertyId: myTenant.propertyId,
      roomId: myTenant.roomId || null,
      category,
      priority: priority || "medium",
      title,
      description,
      status: "open",
    }).returning();

    await notifyOwner(myTenant.propertyId, "complaints", { title: "New complaint", body: `${myTenant.name}: ${title}`, link: "/owner/complaints" });

    return apiResponse(complaint, 201);
  } catch (err) {
    console.error("Complaints POST error:", err);
    return apiError("Failed to create complaint", 500);
  }
}
