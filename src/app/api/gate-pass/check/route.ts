import { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { findPass, passState, type PassState } from "@/lib/gate-pass";
import { staffProperty } from "@/lib/staff";
import { apiResponse, apiError, formatDate } from "@/lib/utils";

/** The guard's check of a scanned QR code or a typed 6-digit code. It only looks; checking in is a separate step. */
export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "staff") return apiError("Forbidden", 403);
    const propertyId = await staffProperty(authUser.userId);
    if (!propertyId) return apiError("You're not linked to a property yet", 403);

    const { code } = await req.json();
    const input = typeof code === "string" ? code.replace(/\s/g, "") : "";
    const by = /^\d{6}$/.test(input) ? "pass_code" : "pass_token";
    const value = by === "pass_code" ? input : /(?:^|#)([0-9a-f]{32})$/.exec(input)?.[1];
    const refuse = (reason: string) => apiResponse({ valid: false, reason });
    if (!value) return refuse("This is not a NestOps gate pass");

    const pass = await findPass(by, value, propertyId);
    if (!pass) return refuse(await findPass(by, value) ? "This pass is for another property" : "No pass has this code");

    const date = formatDate(pass.expectedDate);
    const reasons: Partial<Record<PassState, string>> = {
      not_yet: `This pass is for ${date}, not today`,
      expired: `This pass was for ${date} and has expired`,
      used: "This pass has already been used",
      cancelled: "This visit was cancelled",
    };
    const state = passState(pass);
    return apiResponse({
      valid: !reasons[state],
      reason: reasons[state] ?? null,
      action: state === "valid" ? "checked_in" : state === "inside" ? "checked_out" : null,
      visitor: {
        id: pass.id, name: pass.visitorName, phone: pass.visitorPhone, purpose: pass.purpose,
        tenantName: pass.tenantName, roomNumber: pass.roomNumber, expectedTime: pass.expectedTime, checkInTime: pass.checkInTime,
      },
    });
  } catch (err) {
    console.error("Gate check error:", err);
    return apiError("Could not check the pass", 500);
  }
}
