import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { notices, properties, tenants } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { staffProperty } from "@/lib/staff";
import { notifyNotice } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc, or } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    if (authUser.role === "owner") {
      const ownerProps = await db.select({ id: properties.id }).from(properties)
        .where(eq(properties.ownerId, authUser.userId));
      const propIds = ownerProps.map(p => p.id);

      const noticeList = await db.select().from(notices)
        .where(
          propIds.length > 0
            ? or(inArray(notices.propertyId, propIds), eq(notices.ownerId, authUser.userId))
            : eq(notices.ownerId, authUser.userId)
        )
        .orderBy(desc(notices.publishDate));

      return apiResponse(noticeList);
    }

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));

      const noticeList = await db.select().from(notices)
        .where(
          myTenant?.propertyId
            ? or(eq(notices.propertyId, myTenant.propertyId), eq(notices.isGlobal, true))
            : eq(notices.isGlobal, true)
        )
        .orderBy(desc(notices.publishDate));

      return apiResponse(noticeList);
    }

    if (authUser.role === "staff") {
      const propertyId = await staffProperty(authUser.userId);
      const noticeList = await db.select().from(notices)
        .where(propertyId ? or(eq(notices.propertyId, propertyId), eq(notices.isGlobal, true)) : eq(notices.isGlobal, true))
        .orderBy(desc(notices.publishDate));
      return apiResponse(noticeList);
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("Notices GET error:", err);
    return apiError("Failed to fetch notices", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const { propertyId, title, description, publishDate, expiryDate, isGlobal } = body;

    if (!title || !description || !publishDate) {
      return apiError("Title, description, and publish date are required", 400);
    }

    if (propertyId) {
      const [property] = await db.select().from(properties)
        .where(and(eq(properties.id, propertyId), eq(properties.ownerId, authUser.userId)));
      if (!property) return apiError("Property not found", 404);
    }

    const [notice] = await db.insert(notices).values({
      ownerId: authUser.userId,
      propertyId: propertyId || null,
      title,
      description,
      publishDate: new Date(publishDate),
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      isGlobal: isGlobal || false,
    }).returning();

    if (propertyId || isGlobal) await notifyNotice({ propertyId: isGlobal ? null : propertyId, ownerId: authUser.userId }, title);

    return apiResponse(notice, 201);
  } catch (err) {
    console.error("Notices POST error:", err);
    return apiError("Failed to create notice", 500);
  }
}
