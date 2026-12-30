import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { query, mssql } from "@/db";
import { hashPassword, passwordProblem } from "@/lib/auth";
import { allow, clientAddress, TOO_MANY } from "@/lib/rate-limit";
import { apiResponse, apiError } from "@/lib/utils";

export async function POST(req: NextRequest) {
  try {
    const { token, password } = await req.json();
    const problem = passwordProblem(password);
    if (problem) return apiError(problem, 400);
    if (!allow([{ key: `reset:${clientAddress(req)}`, max: 30, minutes: 15 }])) return apiError(TOO_MANY, 429);

    // One batch, so a link can only be used once even if it is submitted twice at the same moment.
    const changed = await query(
      `SET XACT_ABORT ON;
       SET NOCOUNT ON;
       DECLARE @used TABLE (user_id NVARCHAR(36), expires_at DATETIME2);
       BEGIN TRANSACTION;
       DELETE FROM password_reset_tokens OUTPUT DELETED.user_id, DELETED.expires_at INTO @used WHERE token_hash = @hash;
       DELETE FROM @used WHERE expires_at < GETDATE();
       DELETE FROM password_reset_tokens WHERE user_id IN (SELECT user_id FROM @used);
       UPDATE users SET password_hash = @passwordHash, session_version += 1, updated_at = GETDATE()
         WHERE is_active = 1 AND id IN (SELECT user_id FROM @used);
       COMMIT;
       SELECT u.id FROM users u JOIN @used x ON x.user_id = u.id WHERE u.is_active = 1;`,
      {
        hash:         { value: createHash("sha256").update(String(token)).digest("hex"), type: mssql.NVarChar },
        passwordHash: { value: await hashPassword(password), type: mssql.NVarChar },
      }
    );
    if (!changed.length) return apiError("This reset link is invalid or has expired. Please request a new one.", 400);
    return apiResponse({ message: "Password changed" });
  } catch (err) {
    console.error("Reset password error:", err);
    return apiError("Could not reset the password", 500);
  }
}
