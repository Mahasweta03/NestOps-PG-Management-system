import { NextRequest } from "next/server";
import { accessProblem, findAccount, session } from "@/lib/accounts";
import { comparePassword } from "@/lib/auth";
import { allow, clientAddress, giveBack, TOO_MANY } from "@/lib/rate-limit";
import { apiResponse, apiError } from "@/lib/utils";

// Matches no password. Compared when there is no account, so both answers take equally long.
const NO_ACCOUNT_HASH = "$2b$12$" + "x".repeat(53);

export async function POST(req: NextRequest) {
  try {
    const { email: address, password } = await req.json();
    if (typeof address !== "string" || typeof password !== "string" || !address.trim() || !password) {
      return apiError("Email and password are required", 400);
    }
    const email = address.trim().slice(0, 255);

    const ip = clientAddress(req);
    const person = `login:${email.toLowerCase()}`;
    const limits = [
      { key: `${person}:${ip}`, max: 5, minutes: 15 },
      { key: person, max: 30, minutes: 15 }, // guesses spread over many addresses
      { key: `login-from:${ip}`, max: 100, minutes: 15 }, // one address trying many accounts
    ];
    if (!allow(limits)) return apiError(TOO_MANY, 429);

    const user = await findAccount("email", email);
    const valid = await comparePassword(password, user?.password_hash ?? NO_ACCOUNT_HASH);
    if (!user || !valid) return apiError("Invalid credentials", 401);
    giveBack(...limits.map(l => l.key));

    const problem = accessProblem(user);
    return problem ? apiError(problem, 403) : apiResponse(session(user));
  } catch (err) {
    console.error("Login error:", err);
    return apiError("Login failed", 500);
  }
}
