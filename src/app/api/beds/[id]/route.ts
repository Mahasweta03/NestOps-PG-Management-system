import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { beds, properties, rooms } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import { eq } from "@/db/query-builder";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { id } = await params;
    const body = await req.json();
    const { status } = body;

    const [bedRecord] = await db.select().from(beds).where(eq(beds.id, id));
    if (!bedRecord) return apiError("Bed not found", 404);
    const [room] = await db.select().from(rooms).where(eq(rooms.id, bedRecord.roomId));
    const [property] = room
      ? await db.select().from(properties).where(eq(properties.id, room.propertyId))
      : [];
    if (!property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);

    const [bed] = await db.update(beds)
      .set({ status, updatedAt: new Date() })
      .where(eq(beds.id, id))
      .returning();

    if (!bed) return apiError("Bed not found", 404);
    return apiResponse(bed);
  } catch (err) {
    console.error("Bed PUT error:", err);
    return apiError("Failed to update bed", 500);
  }
}
