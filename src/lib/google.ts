import jwt from "jsonwebtoken";

export interface GoogleProfile { sub: string; email: string; email_verified: boolean; name?: string; hd?: string }

let certs: { byId: Record<string, string>; expires: number } | null = null;

async function getCert(keyId: string): Promise<string | undefined> {
  if (!certs || certs.expires < Date.now() || !certs.byId[keyId]) {
    const res = await fetch(process.env.GOOGLE_CERTS_URL || "https://www.googleapis.com/oauth2/v1/certs", {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Google certificates: HTTP ${res.status}`);
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 300);
    certs = { byId: await res.json(), expires: Date.now() + maxAge * 1000 };
  }
  return certs.byId[keyId];
}

/** Checks that Google issued this sign-in for this app. Returns null if it did not. */
export async function verifyGoogleCredential(credential: string, clientId: string): Promise<GoogleProfile | null> {
  const keyId = jwt.decode(credential, { complete: true })?.header.kid;
  const cert = keyId && await getCert(keyId);
  if (!cert) return null;
  try {
    const profile = jwt.verify(credential, cert, {
      algorithms: ["RS256"],
      audience: clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
    }) as unknown as GoogleProfile;
    return profile.sub && profile.email && profile.email_verified ? profile : null;
  } catch {
    return null;
  }
}
