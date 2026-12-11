import { requireAcademy } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/stripe";
import { accountCanCharge } from "@/lib/connect";
import { money, per, totalWithFee, date, statusInfo, academyNet, cutFromInvoicePercent } from "@/lib/format";
import { TopBar, TestBanner, StripeBadge, LogoutButton } from "@/components/Brand";
import { CopyButton, WhatsAppButton } from "@/components/CopyButton";
import { Submit } from "@/components/Submit";
import { AcademyTabs } from "@/components/AcademyTabs";
import { cancelSubscription } from "./actions";

type SP = Promise<Record<string, string | undefined>>;

export default async function Academia({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const { academy } = await requireAcademy();
  const supabase = db();

  // Si la academia acaba de volver del formulario de Stripe, refrescamos su estado.
  let chargesEnabled: boolean = academy.charges_enabled;
  if (academy.stripe_account_id && !chargesEnabled) {
    try {
      chargesEnabled = await accountCanCharge(academy.stripe_account_id);
      if (chargesEnabled) await supabase.from("academies").update({ charges_enabled: true }).eq("id", academy.id);
    } catch (e) {
      console.error(e);
    }
  }

  // Paso único antes del panel: conectar su cuenta de Stripe.
  if (!chargesEnabled) {
    const started = !!academy.stripe_account_id;
    return (
      <>
        <TopBar subtitle={academy.name} href="/academia" right={<><StripeBadge connected={false} /><LogoutButton /></>} />
        <div className="narrow" style={{ paddingTop: 48 }}>
          <div className="glass card stack enter" style={{ textAlign: "center", alignItems: "center", padding: 32 }}>
            <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--stripe)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 30 }}>S</span>
            <span className="eyebrow">Bienvenido, {academy.name}</span>
            <h2>{started ? "Termina tu registro en Stripe" : "Conecta tu cuenta de Stripe"}</h2>
            <p className="muted">
              {started
                ? "Stripe todavía necesita algunos datos o está revisándolos. Si ya terminaste, espera unos minutos y vuelve a entrar."
                : "Con Stripe recibes los pagos de tus alumnos directo en tu cuenta bancaria. Ten a la mano tu RFC, INE y CLABE."}
            </p>
            {sp.error && <div className="notice err" style={{ width: "100%" }}>{sp.error}</div>}
            <a className="btn stripe block" href="/api/stripe/connect">{started ? "Continuar en Stripe" : "Conectar con Stripe"}</a>
            <p className="muted small">En modo de prueba puedes llenar el formulario con datos de prueba.</p>
          </div>
        </div>
      </>
    );
  }

  const [{ data: subs }, { data: plans }] = await Promise.all([
    supabase.from("subscriptions").select("*, plans(name, amount, interval)").eq("academy_id", academy.id).order("created_at", { ascending: false }),
    supabase.from("plans").select("id, name, description, amount, interval").eq("academy_id", academy.id).eq("active", true).order("amount"),
  ]);
  const planList = plans || [];
  const fee = Number(academy.platform_fee_percent ?? 0);
  const planCount = planList.length;

  const link = `${siteUrl()}/a/${academy.slug}`;
  const all = subs || [];
  const isActive = (s: { status: string }) => s.status === "active" || s.status === "trialing";
  const isPending = (s: { status: string }) => s.status === "past_due" || s.status === "unpaid";
  const active = all.filter(isActive);
  const pending = all.filter(isPending);
  const mrr = active.reduce((sum, s) => {
    const p = s.plans as { amount: number; interval: string } | null;
    if (!p) return sum;
    const a = (s.amount ?? p.amount) - cutFromInvoicePercent(s.amount ?? p.amount, s.application_fee_percent);
    return sum + (p.interval === "week" ? (a * 52) / 12 : a);
  }, 0);

  const filter = sp.filtro || "todos";
  const shown = all.filter((s) => {
    if (filter === "activos") return isActive(s);
    if (filter === "pendientes") return isPending(s);
    if (filter === "bajas") return s.status === "canceled";
    return true;
  });
  const filters = [
    ["todos", "Todos", all.length],
    ["activos", "Al día", active.length],
    ["pendientes", "Pendientes", pending.length],
    ["bajas", "Bajas", all.filter((s) => s.status === "canceled").length],
  ] as const;

  return (
    <>
      <TopBar subtitle="Panel de la academia" href="/academia" right={<><StripeBadge connected /><LogoutButton /></>} />
      <TestBanner />
      <div className="stack cascade" style={{ paddingTop: 28, gap: 18 }}>
        <div className="row enter" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <div className="stack" style={{ gap: 6 }}>
            <span className="eyebrow">Tus clientes</span>
            <h1 style={{ fontSize: 40 }}>{academy.name}</h1>
          </div>
          <AcademyTabs current="clientes" />
        </div>

        {sp.error && <div className="notice err">{sp.error}</div>}
        {sp.ok && <div className="notice ok">{sp.ok}</div>}

        <div className="grid enter">
          <div className="glass card"><div className="muted small">Clientes al día</div><div className="stat">{active.length}</div></div>
          <div className="glass card"><div className="muted small">Ingreso mensual recurrente (lo que recibes)</div><div className="stat">{money(Math.round(mrr))}</div></div>
          <div className="glass card"><div className="muted small">Pagos pendientes</div><div className="stat" style={{ color: "var(--warn-fg)" }}>{pending.length}</div></div>
        </div>

        <div className="glass card row enter">
          <div className="stack" style={{ gap: 4, flex: "1 1 300px" }}>
            <h3>Enlace para tus clientes</h3>
            <p className="muted small">
              {planCount
                ? "Mándalo por WhatsApp. Cada cliente elige su plan, deja sus datos y paga con tarjeta."
                : "Connect está preparando tus planes. Cuando estén listos, tus clientes ya podrán inscribirse con este enlace."}
            </p>
          </div>
          <span className="code">{link}</span>
          <CopyButton text={link} />
          <WhatsAppButton text={`Inscríbete a ${academy.name} y paga tu mensualidad automática aquí: ${link}`} />
        </div>

        <div className="glass card stack enter">
          <div className="stack" style={{ gap: 4 }}>
            <h2 style={{ fontSize: 22 }}>Tus planes</h2>
            <p className="muted small">Estos son los planes que tus clientes pueden elegir. Si quieres cambiar alguno, pídeselo a Connect.</p>
          </div>
          {planCount === 0 && <p className="muted small">Connect todavía está preparando tus planes.</p>}
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
            {planList.map((p) => (
              <div key={p.id} className="plan-row stack" style={{ gap: 4 }}>
                <b>{p.name}</b>
                {p.description && <span className="muted small">{p.description}</span>}
                <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>{money(p.amount)} <span className="muted small" style={{ fontWeight: 600 }}>{per(p.interval)}</span></span>
                <span className="muted small">
                  {fee > 0 ? `Recibes ${money(academyNet(p.amount, fee))} (precio menos ${fee}% de Connect)` : "Recibes el precio completo"}
                  {` · tu cliente paga ${money(totalWithFee(p.amount))} con el cargo por servicio`}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass card stack enter">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: 22 }}>Clientes</h2>
            <nav className="row" style={{ gap: 6, padding: 4, borderRadius: 14, background: "rgba(20,20,60,.06)" }} aria-label="Filtrar clientes">
              {filters.map(([id, label, n]) => (
                <a key={id} href={`/academia?filtro=${id}`} aria-current={filter === id ? "page" : undefined}
                  style={{ padding: "8px 14px", borderRadius: 10, textDecoration: "none", color: "var(--ink)", fontWeight: 600, fontSize: 14, background: filter === id ? "#fff" : "transparent" }}>
                  {label} · {n}
                </a>
              ))}
            </nav>
          </div>
          <div className="table">
            <table>
              <thead>
                <tr><th>Cliente</th><th>Plan</th><th>Próximo cobro</th><th>Estado</th><th style={{ textAlign: "right" }}>Acción</th></tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const st = statusInfo(s.status, s.cancel_at_period_end);
                  const p = s.plans as { name: string; amount: number; interval: string } | null;
                  return (
                    <tr key={s.id}>
                      <td><b>{s.student_name}</b><div className="muted small">{s.email}{s.phone ? ` · ${s.phone}` : ""}</div></td>
                      <td>{p ? `${p.name} · ${money(s.amount ?? p.amount)}` : "—"}</td>
                      <td>{s.status === "canceled" ? "—" : date(s.current_period_end)}</td>
                      <td><span className={`chip ${st.tone}`}>{st.label}</span></td>
                      <td style={{ textAlign: "right" }}>
                        {s.status !== "canceled" && (
                          <form action={cancelSubscription}>
                            <input type="hidden" name="id" value={s.id} />
                            <Submit className="btn danger" pendingText="…" confirm={`¿Dar de baja a ${s.student_name}? Se detienen sus cobros automáticos desde hoy.`}>Dar de baja</Submit>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>Todavía no hay clientes aquí. Comparte tu enlace para empezar.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
