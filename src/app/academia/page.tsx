import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/stripe";
import { accountCanCharge } from "@/lib/connect";
import { money, per, totalWithFee, date, statusInfo } from "@/lib/format";
import { TopBar, TestBanner } from "@/components/Brand";
import { CopyButton, WhatsAppButton } from "@/components/CopyButton";
import { Submit } from "@/components/Submit";
import { createAcademy, createPlan, archivePlan, cancelSubscription } from "./actions";

type SP = Promise<Record<string, string | undefined>>;

export default async function Academia({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await currentUser();
  if (!user) redirect("/entrar?next=/academia");

  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("*").eq("owner_id", user.id).maybeSingle();

  const logout = (
    <form action="/auth/salir" method="post">
      <button className="btn ghost">Salir</button>
    </form>
  );

  if (!academy) {
    return (
      <>
        <TopBar right={logout} subtitle="Panel de la academia" />
        <div className="narrow" style={{ paddingTop: 48 }}>
          <form action={createAcademy} className="glass card stack enter">
            <span className="eyebrow">Paso 1</span>
            <h2>Registra tu academia</h2>
            {sp.error && <div className="notice err">{sp.error}</div>}
            <label>Nombre de la academia<input name="name" required placeholder="Estudio Luna" /></label>
            <label>Descripción corta (opcional)<input name="description" placeholder="Danza contemporánea y ballet" /></label>
            <Submit className="btn block">Crear academia</Submit>
          </form>
        </div>
      </>
    );
  }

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

  const [{ data: plans }, { data: subs }] = await Promise.all([
    supabase.from("plans").select("*").eq("academy_id", academy.id).eq("active", true).order("amount"),
    supabase.from("subscriptions").select("*, plans(name, amount, interval)").eq("academy_id", academy.id).order("created_at", { ascending: false }),
  ]);

  const link = `${siteUrl()}/a/${academy.slug}`;
  const all = subs || [];
  const active = all.filter((s) => s.status === "active" || s.status === "trialing");
  const pending = all.filter((s) => s.status === "past_due" || s.status === "unpaid");
  const mrr = active.reduce((sum, s) => {
    const p = s.plans as { amount: number; interval: string } | null;
    if (!p) return sum;
    return sum + (p.interval === "week" ? (p.amount * 52) / 12 : p.amount);
  }, 0);
  const in7 = Date.now() + 7 * 864e5;
  const soon = active.filter((s) => s.current_period_end && new Date(s.current_period_end).getTime() <= in7).length;

  const filter = sp.filtro || "todos";
  const shown = all.filter((s) => {
    if (filter === "activos") return s.status === "active" || s.status === "trialing";
    if (filter === "pendientes") return s.status === "past_due" || s.status === "unpaid";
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
      <TopBar right={logout} subtitle="Panel de la academia" />
      <TestBanner />
      <div className="stack" style={{ paddingTop: 28, gap: 18 }}>
        <div className="row enter" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <div className="stack" style={{ gap: 6 }}>
            <span className="eyebrow">Panel de la academia</span>
            <h1 style={{ fontSize: 40 }}>{academy.name}</h1>
          </div>
        </div>

        {sp.error && <div className="notice err">{sp.error}</div>}
        {sp.ok && <div className="notice ok">{sp.ok}</div>}

        <div className="grid enter">
          <div className="glass card"><div className="muted small">Suscriptores al día</div><div className="stat">{active.length}</div></div>
          <div className="glass card"><div className="muted small">Ingreso mensual recurrente</div><div className="stat">{money(Math.round(mrr))}</div></div>
          <div className="glass card"><div className="muted small">Pagos pendientes</div><div className="stat" style={{ color: "var(--warn-fg)" }}>{pending.length}</div></div>
          <div className="glass card"><div className="muted small">Cobros en los próximos 7 días</div><div className="stat">{soon}</div></div>
        </div>

        <div className="glass card row enter">
          <span style={{ width: 44, height: 44, borderRadius: 14, background: "var(--stripe)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 20 }}>S</span>
          <div className="stack" style={{ gap: 4, flex: "1 1 300px" }}>
            <div className="row" style={{ gap: 8 }}>
              <h3>Pagos con Stripe</h3>
              <span className={`chip ${chargesEnabled ? "ok" : "warn"}`}>
                {chargesEnabled ? "Lista para cobrar" : academy.stripe_account_id ? "Falta completar" : "Sin conectar"}
              </span>
            </div>
            <p className="muted small">
              {chargesEnabled
                ? "Los cobros de tus alumnos se depositan directo en tu cuenta bancaria, menos la comisión de Stripe."
                : "Abre tu cuenta de Stripe (RFC, INE y CLABE) para empezar a cobrar. En modo de prueba puedes usar datos de prueba."}
            </p>
          </div>
          {!chargesEnabled && <a className="btn stripe" href="/api/stripe/connect">{academy.stripe_account_id ? "Continuar en Stripe" : "Conectar pagos"}</a>}
          {chargesEnabled && <a className="btn ghost" href="https://dashboard.stripe.com/test/dashboard" target="_blank" rel="noopener">Abrir Stripe</a>}
        </div>

        <div className="glass card row enter">
          <div className="stack" style={{ gap: 4, flex: "1 1 300px" }}>
            <h3>Enlace de inscripción</h3>
            <p className="muted small">Mándalo a tus clientes por WhatsApp. Cada uno se inscribe con sus datos y su tarjeta.</p>
          </div>
          <span className="code">{link}</span>
          <CopyButton text={link} />
          <WhatsAppButton text={`Inscríbete a ${academy.name} y paga tu mensualidad automática aquí: ${link}`} />
        </div>

        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", alignItems: "start" }}>
          <div className="glass card stack enter">
            <h2 style={{ fontSize: 22 }}>Tus planes</h2>
            {(plans || []).length === 0 && <p className="muted small">Aún no tienes planes. Crea el primero para que tus alumnos puedan inscribirse.</p>}
            {(plans || []).map((p) => (
              <div key={p.id} className="row" style={{ justifyContent: "space-between", padding: "12px 14px", borderRadius: 16, background: "rgba(255,255,255,.6)" }}>
                <div>
                  <b>{p.name}</b>
                  <div className="muted small">Recibes {money(p.amount)} {per(p.interval)} · el alumno paga {money(totalWithFee(p.amount))}</div>
                </div>
                <form action={archivePlan}>
                  <input type="hidden" name="id" value={p.id} />
                  <Submit className="btn danger" pendingText="…" confirm={`¿Quitar el plan ${p.name}? Los alumnos que ya lo tienen siguen pagándolo.`}>Quitar</Submit>
                </form>
              </div>
            ))}
          </div>

          <form action={createPlan} className="glass card stack enter">
            <h2 style={{ fontSize: 22 }}>Nuevo plan</h2>
            <label>Nombre<input name="name" required placeholder="Mensual 8 clases" /></label>
            <label>Descripción (opcional)<input name="description" placeholder="2 clases por semana" /></label>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <label>Precio (MXN)<input name="amount" type="number" min="10" step="1" required placeholder="600" /></label>
              <label>Se cobra
                <select name="interval" defaultValue="month">
                  <option value="month">Cada mes</option>
                  <option value="week">Cada semana</option>
                </select>
              </label>
            </div>
            <p className="muted small">Pon lo que quieres recibir completo. Al alumno se le suma un cargo por servicio que cubre las comisiones de Stripe, así a ti te llega el precio exacto.</p>
            <Submit className="btn" pendingText="Creando en Stripe…">Crear plan</Submit>
            {!chargesEnabled && <p className="muted small">Primero conecta tus pagos con Stripe.</p>}
          </form>
        </div>

        <div className="glass card stack enter">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: 22 }}>Suscriptores</h2>
            <nav className="row" style={{ gap: 6, padding: 4, borderRadius: 14, background: "rgba(20,20,60,.06)" }} aria-label="Filtrar suscriptores">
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
                <tr><th>Alumno</th><th>Plan</th><th>Próximo cobro</th><th>Estado</th><th style={{ textAlign: "right" }}>Acción</th></tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const st = statusInfo(s.status, s.cancel_at_period_end);
                  const p = s.plans as { name: string; amount: number; interval: string } | null;
                  return (
                    <tr key={s.id}>
                      <td><b>{s.student_name}</b><div className="muted small">{s.email}{s.phone ? ` · ${s.phone}` : ""}</div></td>
                      <td>{p ? `${p.name} · ${money(p.amount)}` : "—"}</td>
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
                  <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>Todavía no hay suscriptores aquí. Comparte tu enlace para empezar.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="muted small">Aquí no se agregan alumnos a mano: cada alumno se inscribe con tu enlace y deja sus propios datos y tarjeta.</p>
        </div>
      </div>
    </>
  );
}
