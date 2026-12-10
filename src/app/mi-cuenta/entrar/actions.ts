"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/stripe";

// El alumno entra solo con su correo: le mandamos un enlace mágico (sin contraseña).
export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email.includes("@")) redirect(`/mi-cuenta/entrar?error=${encodeURIComponent("Escribe tu correo.")}`);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${siteUrl()}/auth/callback?next=/mi-cuenta`, shouldCreateUser: true },
  });
  if (error) {
    console.error("magic link", error);
    const msg = /rate|seconds/i.test(error.message)
      ? "Ya te mandamos un enlace hace poco. Espera un minuto y vuelve a intentar."
      : "No pudimos mandar el correo. Intenta de nuevo.";
    redirect(`/mi-cuenta/entrar?email=${encodeURIComponent(email)}&error=${encodeURIComponent(msg)}`);
  }
  redirect(`/mi-cuenta/entrar?enviado=1&email=${encodeURIComponent(email)}`);
}
