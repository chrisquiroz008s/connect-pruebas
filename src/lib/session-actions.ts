"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { endSession, hashPassword, normalizeUsername, startSession, verifyPassword, type Account } from "@/lib/auth";

// Una sola entrada para todos: administradores de Connect y academias.
// Cada quien llega a su panel según su tipo de cuenta.

export type LoginState =
  | { status: "idle" }
  | { status: "error"; message: string; username?: string; step?: "login" | "create" }
  | { status: "create"; username: string }
  | { status: "ok"; to: string; name: string; role: "admin" | "academy" };

async function findAccount(username: string): Promise<Account | null> {
  if (!username) return null;
  const { data } = await db()
    .from("accounts")
    .select("id, username, password_hash, role, academy_id")
    .eq("username", username)
    .maybeSingle();
  return (data as Account) || null;
}

async function welcome(acc: Account): Promise<LoginState> {
  if (acc.role === "admin") return { status: "ok", to: "/connect", name: "Connect", role: "admin" };
  const { data } = await db().from("academies").select("name").eq("id", acc.academy_id).maybeSingle();
  return { status: "ok", to: "/academia", name: data?.name || acc.username, role: "academy" };
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = normalizeUsername(formData.get("username"));
  const password = String(formData.get("password") || "");
  const acc = await findAccount(username);
  if (!acc) return { status: "error", message: "No encontramos ese usuario. Revisa que esté escrito igual que te lo dio Connect.", username };
  // Primera vez de una academia: todavía no tiene contraseña, así que la crea.
  if (!acc.password_hash && acc.role === "academy") return { status: "create", username };
  if (!verifyPassword(password, acc.password_hash)) return { status: "error", message: "Usuario o contraseña incorrectos.", username };
  await startSession(acc);
  return welcome(acc);
}

export async function createPassword(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = normalizeUsername(formData.get("username"));
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");
  const fail = (message: string): LoginState => ({ status: "error", message, username, step: "create" });
  const acc = await findAccount(username);
  if (!acc || acc.role !== "academy") return { status: "error", message: "No encontramos ese usuario.", username };
  if (acc.password_hash) return { status: "error", message: "Este usuario ya tiene contraseña. Escríbela para entrar.", username };
  if (password.length < 8) return fail("La contraseña debe tener al menos 8 caracteres.");
  if (password !== confirm) return fail("Las contraseñas no coinciden.");
  const hash = hashPassword(password);
  // Solo se guarda si sigue sin contraseña (evita que dos personas la creen a la vez).
  const { data: updated } = await db()
    .from("accounts")
    .update({ password_hash: hash, password_set_at: new Date().toISOString() })
    .eq("id", acc.id)
    .is("password_hash", null)
    .select("id")
    .maybeSingle();
  if (!updated) return { status: "error", message: "Este usuario ya tiene contraseña. Escríbela para entrar.", username };
  const withHash = { ...acc, password_hash: hash };
  await startSession(withHash);
  return welcome(withHash);
}

export async function logout() {
  await endSession();
  redirect("/");
}
