import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { visitors, tenants, users, properties, rooms } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { staffProperty } from "@/lib/staff";
import { notifyOwner, notifyStaff } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc, gte, lte } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const today = url.searchParams.get("today");

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant) return apiError("Tenant not found", 404);

      const vis = await db.select().from(visitors)
        .where(eq(visitors.tenantId, myTenant.id))
        .orderBy(desc(visitors.expectedDate));
      return apiResponse(vis);
    }

    if (authUser.role === "owner") {
      const ownerProps = await db.select({ id: properties.id }).from(properties)
        .where(eq(properties.ownerId, authUser.userId));
      const propIds = ownerProps.map(p => p.id);
      if (propIds.length === 0) return apiResponse([]);

      const conditions = [inArray(visitors.propertyId, propIds)];
      if (status) conditions.push(eq(visitors.status, status as any));

      const vis = await db.select({
        visitor: visitors,
        tenantUser: { name: tenants.name },
        room: { roomNumber: rooms.roomNumber },
        property: { name: properties.name },
      }).from(visitors)
        .leftJoin(tenants, eq(visitors.tenantId, tenants.id))
        .leftJoin(users, eq(tenants.userId, users.id))
        .leftJoin(rooms, eq(tenants.roomId, rooms.id))
        .leftJoin(properties, eq(visitors.propertyId, properties.id))
        .where(and(...conditions))
        .orderBy(desc(visitors.expectedDate));

      return apiResponse(vis.map(v => ({
        ...v.visitor,
        tenantName: v.tenantUser?.name || "",
        roomNumber: v.room?.roomNumber || "",
        propertyName: v.property?.name || "",
      })));
    }

    if (authUser.role === "staff") {
      const propertyId = await staffProperty(authUser.userId);
      if (!propertyId) return apiResponse([]);

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date();
      endOfDay.setHours(23, 59, 59, 999);

      const conditions = [eq(visitors.propertyId, propertyId)];
      if (today === "true") {
        conditions.push(gte(visitors.expectedDate, startOfDay));
        conditions.push(lte(visitors.expectedDate, endOfDay));
      }
      if (status) conditions.push(eq(visitors.status, status as any));

      const vis = await db.select({
        visitor: visitors,
        tenantUser: { name: tenants.name },
        room: { roomNumber: rooms.roomNumber },
        property: { name: properties.name },
      }).from(visitors)
        .leftJoin(tenants, eq(visitors.tenantId, tenants.id))
        .leftJoin(users, eq(tenants.userId, users.id))
        .leftJoin(rooms, eq(tenants.roomId, rooms.id))
        .leftJoin(properties, eq(visitors.propertyId, properties.id))
        .where(and(...conditions))
        .orderBy(desc(visitors.expectedDate));

      return apiResponse(vis.map(v => ({
        ...v.visitor,
        tenantName: v.tenantUser?.name || "",
        roomNumber: v.room?.roomNumber || "",
        propertyName: v.property?.name || "",
      })));
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("Visitors GET error:", err);
    return apiError("Failed to fetch visitors", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Only tenants can register visitors", 403);

    const body = await req.json();
    const { visitorName, visitorPhone, purpose, expectedDate, expectedTime } = body;

    if (!visitorName || !visitorPhone || !purpose || !expectedDate) {
      return apiError("All required fields must be provided", 400);
    }

    const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
    if (!myTenant || !myTenant.propertyId) {
      return apiError("Tenant not fully registered", 400);
    }

    const [visitor] = await db.insert(visitors).values({
      tenantId: myTenant.id,
      propertyId: myTenant.propertyId,
      visitorName,
      visitorPhone,
      purpose,
      expectedDate: new Date(expectedDate),
      expectedTime: expectedTime || null,
      status: "pending",
    }).returning();

    const message = { title: "Visitor request", body: `${myTenant.name} is expecting ${visitorName}` };
    await notifyOwner(myTenant.propertyId, "visitors", { ...message, link: "/owner/visitors" });
    await notifyStaff(myTenant.propertyId, { ...message, link: "/staff/visitors" });

    return apiResponse(visitor, 201);
  } catch (err) {
    console.error("Visitors POST error:", err);
    return apiError("Failed to register visitor", 500);
  }
}
