import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { money, totalWithFee, per, date, statusInfo } from "@/lib/format";
import { TopBar, TestBanner } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { openPortal, cancelAtPeriodEnd } from "./actions";

export default async function MiCuenta({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await currentUser();
  if (!user?.email) redirect("/mi-cuenta/entrar");

  const { data } = await db()
    .from("subscriptions")
    .select("*, academies(name, slug), plans(name, amount, interval)")
    .ilike("email", user.email)
    .order("created_at", { ascending: false });
  const subs = data || [];

  return (
    <>
      <TopBar subtitle="Mis suscripciones" right={<form action="/auth/salir" method="post"><button className="btn ghost">Salir</button></form>} />
      <TestBanner />
      <div className="stack" style={{ paddingTop: 28, maxWidth: 760, margin: "0 auto" }}>
        <div className="stack enter" style={{ gap: 6 }}>
          <span className="eyebrow">Mis suscripciones</span>
          <h1 style={{ fontSize: 40 }}>Hola</h1>
          <p className="muted">{user.email}</p>
        </div>
        {sp.ok && <div className="notice ok">{sp.ok}</div>}
        {subs.length === 0 && (
          <div className="glass card enter">
            <p className="muted">No encontramos suscripciones con este correo. Inscríbete con el enlace que te mandó tu academia, usando este mismo correo.</p>
          </div>
        )}
        {subs.map((s) => {
          const a = s.academies as { name: string; slug: string } | null;
          const p = s.plans as { name: string; amount: number; interval: string } | null;
          const st = statusInfo(s.status, s.cancel_at_period_end);
          const live = s.status !== "canceled";
          return (
            <div key={s.id} className="glass card stack enter">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <h2 style={{ fontSize: 22 }}>{a?.name}</h2>
                  <div className="muted small">{s.student_name}</div>
                </div>
                <span className={`chip ${st.tone}`}>{st.label}</span>
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                <div><div className="muted small">Plan</div><b>{p?.name || "—"}</b></div>
                <div><div className="muted small">Cobro</div><b>{p ? `${money(totalWithFee(s.amount ?? p.amount))} ${per(p.interval)}` : "—"}</b></div>
                <div><div className="muted small">{s.cancel_at_period_end ? "Activo hasta" : "Próximo cobro"}</div><b>{live ? date(s.current_period_end) : "—"}</b></div>
              </div>
              {live && (
                <div className="row">
                  <form action={openPortal}>
                    <input type="hidden" name="id" value={s.id} />
                    <Submit className="btn stripe" pendingText="Abriendo…">Cambiar tarjeta y ver recibos</Submit>
                  </form>
                  {!s.cancel_at_period_end && (
                    <form action={cancelAtPeriodEnd}>
                      <input type="hidden" name="id" value={s.id} />
                      <Submit className="btn ghost" pendingText="…" confirm="¿Cancelar tu suscripción? Seguirá activa hasta el final del periodo que ya pagaste.">Cancelar suscripción</Submit>
                    </form>
                  )}
                </div>
              )}
              {!live && a && <Link href={`/a/${a.slug}`} className="small">Volver a inscribirme</Link>}
            </div>
          );
        })}
      </div>
    </>
  );
}
