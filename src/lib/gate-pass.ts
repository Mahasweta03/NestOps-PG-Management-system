import { randomBytes, randomInt } from "crypto";
import { execute, isUniqueViolation, query, mssql } from "@/db";
import type { VisitorStatus } from "@/db/schema";

export type PassState = "valid" | "not_yet" | "expired" | "inside" | "used" | "cancelled";

interface PassRow {
  id: string; tenantId: string; propertyId: string; status: VisitorStatus; token: string; code: string;
  visitorName: string; visitorPhone: string; purpose: string; expectedDate: Date; expectedTime: string | null; checkInTime: Date | null;
  tenantName: string; propertyName: string; roomNumber: string | null;
}

const text = (value: string) => ({ value, type: mssql.NVarChar });

/** Gives an approved visitor a pass, unless they already have one. */
export async function createPass(visitorId: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      await execute(
        "UPDATE visitors SET pass_token = @token, pass_code = @code WHERE id = @id AND status = 'approved' AND pass_token IS NULL",
        { id: text(visitorId), token: text(randomBytes(16).toString("hex")), code: text(String(randomInt(1_000_000)).padStart(6, "0")) }
      );
      return;
    } catch (err) {
      if (!isUniqueViolation(err) || attempt === 5) throw err; // another visitor of this property has that code
    }
  }
}

/** Finds a pass. The token and code are kept out of the general visitor lists, so only the tenant can hand them out. */
export async function findPass(by: "id" | "pass_token" | "pass_code", value: string, propertyId?: string): Promise<PassRow | null> {
  const rows = await query<PassRow>(
    `SELECT TOP 1 v.id, v.tenant_id AS tenantId, v.property_id AS propertyId, v.status, v.pass_token AS token, v.pass_code AS code,
       v.visitor_name AS visitorName, v.visitor_phone AS visitorPhone, v.purpose, v.expected_date AS expectedDate,
       v.expected_time AS expectedTime, v.check_in_time AS checkInTime,
       t.name AS tenantName, p.name AS propertyName, r.room_number AS roomNumber
     FROM visitors v
     JOIN tenants t ON t.id = v.tenant_id
     JOIN properties p ON p.id = v.property_id
     LEFT JOIN rooms r ON r.id = t.room_id
     WHERE v.${by} = @value AND v.pass_token IS NOT NULL ${propertyId ? "AND v.property_id = @propertyId" : ""}`,
    { value: text(value), ...(propertyId && { propertyId: text(propertyId) }) }
  );
  return rows[0] ?? null;
}

/** One entry, on the approved date, and one exit. */
export function passState(pass: Pick<PassRow, "status" | "expectedDate">): PassState {
  if (pass.status === "checked_in") return "inside";
  if (pass.status === "checked_out") return "used";
  if (pass.status !== "approved") return "cancelled";
  const day = (date: Date) => new Date(date).setHours(0, 0, 0, 0);
  const difference = day(pass.expectedDate) - day(new Date());
  return difference === 0 ? "valid" : difference > 0 ? "not_yet" : "expired";
}

/** What the visitor may see: no phone or room numbers. */
export function publicPass(pass: PassRow) {
  const state = passState(pass);
  const usable = state === "valid" || state === "not_yet" || state === "inside";
  return {
    state,
    // From configuration, never from the request. The token is after "#", so it stays out of server logs.
    link: usable ? `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/pass#${pass.token}` : null,
    code: usable ? pass.code : null,
    visitorName: pass.visitorName,
    tenantName: pass.tenantName,
    propertyName: pass.propertyName,
    expectedDate: pass.expectedDate,
    expectedTime: pass.expectedTime,
  };
}
