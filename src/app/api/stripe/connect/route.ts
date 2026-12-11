import { NextResponse } from "next/server";
import { stripe, siteUrl } from "@/lib/stripe";
import { currentAccount } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";

// Crea (si hace falta) la cuenta conectada de la academia (Accounts v2, con su propio
// dashboard de Stripe) y la manda al formulario de alta de Stripe.
export async function GET() {
  const acc = await currentAccount();
  if (!acc || acc.role !== "academy" || !acc.academy_id) return NextResponse.redirect(`${siteUrl()}/`);

  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("*").eq("id", acc.academy_id).maybeSingle();
  if (!academy) return NextResponse.redirect(`${siteUrl()}/`);

  try {
    let accountId: string = academy.stripe_account_id;
    if (!accountId) {
      const account = await stripe().v2.core.accounts.create({
        display_name: academy.name,
        identity: { country: "MX" },
        dashboard: "full",
        defaults: {
          currency: "mxn",
          locales: ["es-419"],
          responsibilities: { fees_collector: "stripe", losses_collector: "stripe" },
        },
        configuration: {
          merchant: { capabilities: { card_payments: { requested: true } } },
        },
        metadata: { academy_id: academy.id },
      });
      accountId = account.id;
      await supabase.from("academies").update({ stripe_account_id: accountId }).eq("id", academy.id);
    }

    const link = await stripe().v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: `${siteUrl()}/api/stripe/connect`,
          return_url: `${siteUrl()}/academia?stripe=listo`,
        },
      },
    });
    return NextResponse.redirect(link.url);
  } catch (err) {
    console.error("stripe connect", err);
    const msg = err instanceof Error ? err.message : "Error con Stripe";
    return NextResponse.redirect(`${siteUrl()}/academia?error=${encodeURIComponent(msg.slice(0, 200))}`);
  }
}
