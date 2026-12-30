import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "crypto";
import { query, mssql } from "@/db";
import { accessProblem, findAccount } from "@/lib/accounts";
import { allow, clientAddress, TOO_MANY } from "@/lib/rate-limit";
import { mailConfigured, sendMail } from "@/lib/mail";
import { apiResponse, apiError } from "@/lib/utils";

export async function POST(req: NextRequest) {
  try {
    if (!mailConfigured()) return apiError("Password reset emails are not set up yet", 503);
    const { email } = await req.json();
    if (typeof email !== "string" || !email.trim()) return apiError("Email is required", 400);
    if (!allow([{ key: `forgot:${clientAddress(req)}`, max: 20, minutes: 15 }])) return apiError(TOO_MANY, 429);

    // Runs after the reply, so neither the answer nor its timing reveals who has an account.
    after(() => sendResetLink(email.trim()).catch(err => console.error("Password reset email error:", err)));
    return apiResponse({ message: "If that email has an account, a reset link is on its way." });
  } catch (err) {
    console.error("Forgot password error:", err);
    return apiError("Could not send the reset link", 500);
  }
}

async function sendResetLink(email: string) {
  const user = await findAccount("email", email);
  if (!user || accessProblem(user)) return;

  const token = randomBytes(32).toString("hex");
  const saved = await query(
    `DELETE FROM password_reset_tokens WHERE expires_at < GETDATE();
     INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
     OUTPUT INSERTED.user_id
     SELECT @hash, @userId, DATEADD(MINUTE, 60, GETDATE())
     -- At most one email a minute per account.
     WHERE NOT EXISTS (SELECT 1 FROM password_reset_tokens WITH (UPDLOCK, HOLDLOCK)
                       WHERE user_id = @userId AND created_at > DATEADD(MINUTE, -1, GETDATE()))`,
    {
      hash:   { value: createHash("sha256").update(token).digest("hex"), type: mssql.NVarChar },
      userId: { value: user.id, type: mssql.NVarChar },
    }
  );
  if (!saved.length) return;

  // From configuration, never from the request, so a forged Host header cannot redirect the link.
  // The token is after "#", which browsers do not send to servers or other sites.
  const link = `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/reset-password#${token}`;
  await sendMail({
    to: user.email,
    subject: "Reset your NestOps password",
    text: `Someone asked to reset the password for your NestOps account.\n\nChoose a new password: ${link}\n\nThe link works once and expires in 1 hour. If this wasn't you, ignore this email and your password stays the same.`,
    html: `<p>Someone asked to reset the password for your NestOps account.</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;border-radius:8px;text-decoration:none">Choose a new password</a></p>
<p>The link works once and expires in 1 hour. If this wasn't you, ignore this email and your password stays the same.</p>`,
  });
}
