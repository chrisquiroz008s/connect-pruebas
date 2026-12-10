"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

const safeNext = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
};

export async function signIn(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") || "").trim(),
    password: String(formData.get("password") || ""),
  });
  if (error) redirect(`/entrar?next=${encodeURIComponent(next)}&error=${encodeURIComponent("Correo o contraseña incorrectos.")}`);
  redirect(next);
}

export async function signUp(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signUp({
    email: String(formData.get("email") || "").trim(),
    password: String(formData.get("password") || ""),
  });
  if (error) redirect(`/entrar?modo=crear&next=${encodeURIComponent(next)}&error=${encodeURIComponent(error.message)}`);
  if (!data.session) redirect(`/entrar?next=${encodeURIComponent(next)}&ok=${encodeURIComponent("Te enviamos un correo para confirmar tu cuenta. Después entra aquí.")}`);
  redirect(next);
}
