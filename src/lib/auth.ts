import "server-only";
import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/admin";

// Cuentas propias de Connect (administradores y academias): usuario + contraseña.
// Los alumnos siguen entrando con enlace mágico de Supabase en /mi-cuenta.

export type Role = "admin" | "academy";
export type Account = {
  id: string;
  username: string;
  password_hash: string | null;
  role: Role;
  academy_id: string | null;
};

const COOKIE = "connect_sid";
const MAX_AGE = 60 * 60 * 24 * 14; // 14 días

export const normalizeUsername = (v: unknown) => String(v ?? "").trim().toLowerCase();
export const validUsername = (u: string) => /^[a-z0-9][a-z0-9._-]{2,39}$/.test(u);

// Código de activación de 6 dígitos que Connect le da a la academia junto con su usuario.
export const newActivationCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const MAX_ACTIVATION_ATTEMPTS = 5;

export function sameCode(a: string, b: string | null): boolean {
  if (!b) return false;
  const x = createHash("sha256").update(a.trim()).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `s1$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [v, saltB64, hashB64] = stored.split("$");
  if (v !== "s1" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

function secret(): Buffer {
  const base = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.");
  return createHash("sha256").update("connect-session:" + base).digest();
}

// Huella de la contraseña: si se cambia o se restablece, las sesiones viejas dejan de valer.
const fingerprint = (hash: string | null) => createHash("sha256").update(hash || "").digest("base64url").slice(0, 12);
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export async function startSession(account: Account) {
  const payload = Buffer.from(
    JSON.stringify({ a: account.id, f: fingerprint(account.password_hash), e: Math.floor(Date.now() / 1000) + MAX_AGE })
  ).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentAccount(): Promise<Account | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const good = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  let data: { a: string; f: string; e: number };
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
  if (!data.a || data.e < Date.now() / 1000) return null;
  const { data: acc } = await db()
    .from("accounts")
    .select("id, username, password_hash, role, academy_id")
    .eq("id", data.a)
    .maybeSingle();
  if (!acc || !acc.password_hash || fingerprint(acc.password_hash) !== data.f) return null;
  // Una academia desactivada por Connect ya no puede usar su sesión.
  if (acc.role === "academy") {
    const { data: academy } = await db().from("academies").select("active").eq("id", acc.academy_id).maybeSingle();
    if (!academy?.active) return null;
  }
  return acc as Account;
}

export async function requireAdmin(): Promise<Account> {
  const acc = await currentAccount();
  if (!acc || acc.role !== "admin") redirect("/");
  return acc;
}

export async function requireAcademy() {
  const acc = await currentAccount();
  if (!acc || acc.role !== "academy" || !acc.academy_id) redirect("/");
  const { data: academy } = await db().from("academies").select("*").eq("id", acc.academy_id).maybeSingle();
  if (!academy) redirect("/");
  return { account: acc, academy };
}
