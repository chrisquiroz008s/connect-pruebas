import { NextResponse } from "next/server";
import { stripe, siteUrl } from "@/lib/stripe";
import { currentUser } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";

// Crea (si hace falta) la cuenta Standard de la academia y la manda al formulario de Stripe.
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${siteUrl()}/entrar?next=/academia`);

  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("*").eq("owner_id", user.id).maybeSingle();
  if (!academy) return NextResponse.redirect(`${siteUrl()}/academia`);

  let accountId: string = academy.stripe_account_id;
  if (!accountId) {
    const account = await stripe().accounts.create({
      type: "standard",
      country: "MX",
      email: user.email,
      business_profile: { name: academy.name },
      metadata: { academy_id: academy.id },
    });
    accountId = account.id;
    await supabase.from("academies").update({ stripe_account_id: accountId }).eq("id", academy.id);
  }

  const link = await stripe().accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${siteUrl()}/api/stripe/connect`,
    return_url: `${siteUrl()}/academia?stripe=listo`,
  });
  return NextResponse.redirect(link.url);
}
