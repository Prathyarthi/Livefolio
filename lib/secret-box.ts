import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts values we have to be able to read again, such as the address of a
 * Slack channel. The keys come from NEXTAUTH_SECRET, so changing that means
 * these have to be entered again.
 */
function keyFor(purpose: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "", `livefolio:${purpose}`, 32));
}

/** `context` is the row it belongs to. The value can't be read from any other row. */
export function seal(value: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor("seal"), iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

/** Null when it was changed, belongs to another row, or was sealed with another key. */
export function unseal(sealed: string, context: string): string | null {
  const [version, encoded] = sealed.split(".");
  if (version !== "v1" || !encoded) return null;
  const raw = Buffer.from(encoded, "base64url");
  if (raw.length < 28) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor("seal"), raw.subarray(0, 12))
      .setAAD(Buffer.from(context))
      .setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** A secret of its own for one row, which never has to be stored. */
export function derivedSecret(context: string): string {
  return createHmac("sha256", keyFor("derive")).update(context).digest("hex");
}
