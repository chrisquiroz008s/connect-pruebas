"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { endSession, hashPassword, normalizeUsername, startSession, verifyPassword, type Account, type Role } from "@/lib/auth";

// Inicio de sesión de academias (en "/") y de administradores (en "/connect/entrar").
const loginPage = (role: Role) => (role === "admin" ? "/connect/entrar" : "/");
const home = (role: Role) => (role === "admin" ? "/connect" : "/academia");

async function findAccount(username: string, role: Role): Promise<Account | null> {
  if (!username) return null;
  const { data } = await db()
    .from("accounts")
    .select("id, username, password_hash, role, academy_id")
    .eq("username", username)
    .eq("role", role)
    .maybeSingle();
  return (data as Account) || null;
}

function back(role: Role, params: Record<string, string>): never {
  redirect(`${loginPage(role)}?${new URLSearchParams(params).toString()}`);
}

// Paso 1: usuario. Si existe, pasa al paso 2 (contraseña o crear contraseña).
export async function checkUser(formData: FormData) {
  const role: Role = formData.get("role") === "admin" ? "admin" : "academy";
  const username = normalizeUsername(formData.get("username"));
  const acc = await findAccount(username, role);
  if (!acc) back(role, { error: "No encontramos ese usuario. Revisa que esté escrito igual que te lo dio Connect." });
  back(role, { u: acc.username });
}

export async function login(formData: FormData) {
  const role: Role = formData.get("role") === "admin" ? "admin" : "academy";
  const username = normalizeUsername(formData.get("username"));
  const acc = await findAccount(username, role);
  if (!acc || !verifyPassword(String(formData.get("password") || ""), acc.password_hash))
    back(role, { u: username, error: "Contraseña incorrecta." });
  await startSession(acc);
  redirect(home(role));
}

// Primera vez: la academia crea su propia contraseña.
export async function createPassword(formData: FormData) {
  const username = normalizeUsername(formData.get("username"));
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");
  const acc = await findAccount(username, "academy");
  if (!acc) back("academy", { error: "No encontramos ese usuario." });
  if (acc.password_hash) back("academy", { u: username, error: "Este usuario ya tiene contraseña. Escríbela para entrar." });
  if (password.length < 8) back("academy", { u: username, error: "La contraseña debe tener al menos 8 caracteres." });
  if (password !== confirm) back("academy", { u: username, error: "Las contraseñas no coinciden." });
  const hash = hashPassword(password);
  // Solo se guarda si sigue sin contraseña (evita que dos personas la creen a la vez).
  const { data: updated } = await db()
    .from("accounts")
    .update({ password_hash: hash, password_set_at: new Date().toISOString() })
    .eq("id", acc.id)
    .is("password_hash", null)
    .select("id")
    .maybeSingle();
  if (!updated) back("academy", { u: username, error: "Este usuario ya tiene contraseña. Escríbela para entrar." });
  await startSession({ ...acc, password_hash: hash });
  redirect("/academia");
}

export async function logout(formData: FormData) {
  await endSession();
  redirect(formData.get("to") === "/connect/entrar" ? "/connect/entrar" : "/");
}
