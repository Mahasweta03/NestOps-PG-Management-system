import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { beds, rooms, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import { eq } from "@/db/query-builder";

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const { roomId, bedNumber, status } = body;

    if (!roomId || !bedNumber) {
      return apiError("Room ID and bed number are required", 400);
    }

    const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    const [property] = room
      ? await db.select().from(properties).where(eq(properties.id, room.propertyId))
      : [];
    if (!room || !property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);

    const [bed] = await db.insert(beds).values({
      roomId,
      bedNumber,
      status: status || "available",
    }).returning();

    return apiResponse(bed, 201);
  } catch (err) {
    console.error("Beds POST error:", err);
    return apiError("Failed to create bed", 500);
  }
}
