import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Destino del enlace mágico que llega por correo: canjea el código por una sesión.
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const n = url.searchParams.get("next") || "/mi-cuenta";
  const next = n.startsWith("/") && !n.startsWith("//") ? n : "/mi-cuenta";
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  const msg = "El enlace ya expiró o se abrió en otro navegador. Pide uno nuevo.";
  return NextResponse.redirect(new URL(`/mi-cuenta/entrar?error=${encodeURIComponent(msg)}`, url.origin));
}
