import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { syncCheckoutSession } from "@/lib/sync";
import { TopBar } from "@/components/Brand";
import { money, totalWithFee, per, date } from "@/lib/format";

export default async function Gracias({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const { session_id } = await searchParams;
  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("id, name, stripe_account_id").eq("slug", slug).maybeSingle();
  if (!academy?.stripe_account_id || !session_id) notFound();

  type SubView = { student_name: string; current_period_end: string | null; plans: { name: string; amount: number; interval: string } | null };
  let sub = null as SubView | null;
  try {
    const session = await syncCheckoutSession(session_id, academy.stripe_account_id);
    const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (subId) {
      const { data } = await supabase.from("subscriptions").select("student_name, current_period_end, plans(name, amount, interval)").eq("stripe_subscription_id", subId).maybeSingle();
      sub = data as unknown as SubView | null;
    }
  } catch (e) {
    console.error(e);
  }

  return (
    <>
      <TopBar subtitle="Inscripción con pago automático" />
      <div className="narrow stack" style={{ paddingTop: 40, textAlign: "center" }}>
        <div className="enter" style={{ alignSelf: "center", width: 64, height: 64, borderRadius: 22, background: "var(--ok-bg)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#0E6B34" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <h2 className="enter">¡Ya estás dentro!</h2>
        <div className="hero-card stack enter" style={{ textAlign: "left", gap: 6 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>{academy.name}</b>
            <span className="chip" style={{ background: "rgba(255,255,255,.22)", color: "#fff" }}>Activa</span>
          </div>
          <span style={{ fontSize: 24, fontWeight: 800, marginTop: 30 }}>{sub?.student_name || "Suscripción confirmada"}</span>
          {sub?.plans && <span style={{ opacity: 0.9 }}>{sub.plans.name} · {money(totalWithFee(sub.plans.amount))} {per(sub.plans.interval)}</span>}
          {sub?.current_period_end && <span style={{ opacity: 0.85, fontSize: 14 }}>Próximo cobro automático: {date(sub.current_period_end)}</span>}
        </div>
        <p className="muted enter">Te llegará un recibo por correo en cada cobro. Para ver tus planes o cancelar, entra con el mismo correo.</p>
        <Link href="/mi-cuenta" className="btn block enter">Ver mis suscripciones</Link>
      </div>
    </>
  );
}
