import { NextRequest } from "next/server";
import { findPass, publicPass } from "@/lib/gate-pass";
import { apiResponse, apiError } from "@/lib/utils";

/** The visitor's own view of their pass. They have no account; the secret link is what lets them in. */
export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json();
    const pass = typeof token === "string" && /^[0-9a-f]{32}$/.test(token) ? await findPass("pass_token", token) : null;
    return pass ? apiResponse(publicPass(pass)) : apiError("This gate pass does not exist", 404);
  } catch (err) {
    console.error("Gate pass error:", err);
    return apiError("Could not open the gate pass", 500);
  }
}
