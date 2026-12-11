import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/stripe";
import { accountCanCharge } from "@/lib/connect";
import { money, per, totalWithFee, date, statusInfo } from "@/lib/format";
import { TopBar, LogoutButton } from "@/components/Brand";
import { CopyButton } from "@/components/CopyButton";
import { Submit } from "@/components/Submit";
import { createPlan, archivePlan, resetPassword, removeClients } from "../../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export default async function AcademyAdmin({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("*").eq("id", id).maybeSingle();
  if (!academy) notFound();

  let chargesEnabled: boolean = academy.charges_enabled;
  if (academy.stripe_account_id && !chargesEnabled) {
    try {
      chargesEnabled = await accountCanCharge(academy.stripe_account_id);
      if (chargesEnabled) await supabase.from("academies").update({ charges_enabled: true }).eq("id", academy.id);
    } catch (e) {
      console.error(e);
    }
  }

  const [{ data: account }, { data: plans }, { data: subs }] = await Promise.all([
    supabase.from("accounts").select("username, password_hash, password_set_at").eq("academy_id", academy.id).eq("role", "academy").maybeSingle(),
    supabase.from("plans").select("*").eq("academy_id", academy.id).eq("active", true).order("amount"),
    supabase.from("subscriptions").select("*, plans(name, amount, interval)").eq("academy_id", academy.id).order("created_at", { ascending: false }),
  ]);
  const link = `${siteUrl()}/a/${academy.slug}`;
  const loginUrl = `${siteUrl()}/`;
  const all = subs || [];
  const stripeLabel = chargesEnabled ? "Conectada y lista para cobrar" : academy.stripe_account_id ? "Empezó su registro, falta terminar o Stripe está revisando" : "Todavía no conecta Stripe";
  const invite = account
    ? `Hola, ya tienes acceso a Connect para ${academy.name}.\nEntra a ${loginUrl}\nUsuario: ${account.username}\nLa primera vez creas tu contraseña y conectas tu cuenta de Stripe.`
    : "";

  return (
    <>
      <TopBar dark href="/connect" subtitle="Administración" right={<><Link className="btn ghost" href="/connect">Academias</Link><LogoutButton to="/connect/entrar" /></>} />
      <div className="stack" style={{ paddingTop: 28, gap: 18 }}>
        <div className="stack enter" style={{ gap: 6 }}>
          <Link href="/connect" className="small muted" style={{ textDecoration: "none" }}>‹ Todas las academias</Link>
          <h1 style={{ fontSize: 40 }}>{academy.name}</h1>
          {academy.description && <p className="muted">{academy.description}</p>}
        </div>

        {sp.nuevo && account && (
          <div className="notice ok">
            Academia dada de alta. Mándale su usuario <b>{account.username}</b> y la página de inicio. Ella crea su contraseña y conecta Stripe.
          </div>
        )}
        {sp.error && <div className="notice err">{sp.error}</div>}
        {sp.ok && <div className="notice ok">{sp.ok}</div>}

        <div className="grid enter" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "stretch" }}>
          <div className="glass card stack">
            <h3>Acceso de la academia</h3>
            {account ? (
              <>
                <div className="row"><span className="muted small">Usuario</span><span className="code">{account.username}</span></div>
                <div className="row">
                  <span className="muted small">Contraseña</span>
                  <span className={`chip ${account.password_hash ? "ok" : "warn"}`}>{account.password_hash ? `Creada ${date(account.password_set_at)}` : "Aún no la crea"}</span>
                </div>
                <div className="row">
                  <CopyButton text={invite} label="Copiar invitación" />
                  {account.password_hash && (
                    <form action={resetPassword}>
                      <input type="hidden" name="academy_id" value={academy.id} />
                      <Submit className="btn danger" pendingText="…" confirm="¿Restablecer la contraseña? La academia tendrá que crear una nueva al entrar.">Restablecer contraseña</Submit>
                    </form>
                  )}
                </div>
              </>
            ) : (
              <p className="muted small">Esta academia no tiene usuario.</p>
            )}
          </div>

          <div className="glass card stack">
            <h3>Stripe</h3>
            <span className={`chip ${chargesEnabled ? "ok" : academy.stripe_account_id ? "warn" : "off"}`} style={{ alignSelf: "flex-start" }}>{stripeLabel}</span>
            {academy.stripe_account_id && <div className="row"><span className="muted small">Cuenta</span><span className="code">{academy.stripe_account_id}</span></div>}
            <p className="muted small">La academia conecta Stripe desde su propio panel. El dinero de sus alumnos llega directo a su cuenta.</p>
          </div>

          <div className="glass card stack">
            <h3>Enlace de inscripción</h3>
            <span className="code">{link}</span>
            <div className="row"><CopyButton text={link} /><a className="btn ghost" href={link} target="_blank" rel="noopener">Ver página</a></div>
          </div>
        </div>

        <div className="admin-split">
          <div className="glass card stack enter" style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: 22 }}>Planes de suscripción</h2>
            {(plans || []).length === 0 && <p className="muted small">Sin planes todavía. Sus alumnos no pueden inscribirse hasta que crees al menos uno.</p>}
            {(plans || []).map((p) => (
              <div key={p.id} className="row plan-row" style={{ justifyContent: "space-between" }}>
                <div>
                  <b>{p.name}</b>
                  {p.description && <div className="muted small">{p.description}</div>}
                  <div className="muted small">La academia recibe {money(p.amount)} {per(p.interval)} · el alumno paga {money(totalWithFee(p.amount))}</div>
                </div>
                <form action={archivePlan}>
                  <input type="hidden" name="academy_id" value={academy.id} />
                  <input type="hidden" name="id" value={p.id} />
                  <Submit className="btn danger" pendingText="…" confirm={`¿Quitar el plan ${p.name}? Los alumnos que ya lo tienen siguen pagándolo.`}>Quitar</Submit>
                </form>
              </div>
            ))}
          </div>

          <form action={createPlan} className="glass card stack enter">
            <input type="hidden" name="academy_id" value={academy.id} />
            <h2 style={{ fontSize: 22 }}>Nuevo plan</h2>
            <fieldset disabled={!chargesEnabled} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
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
              <p className="muted small">Es lo que recibe la academia completo. Al alumno se le suma el cargo por servicio que cubre las comisiones de Stripe.</p>
              <Submit className="btn" pendingText="Creando en Stripe…">Crear plan</Submit>
            </fieldset>
            {!chargesEnabled && <p className="muted small">Podrás crear planes cuando la academia termine su registro en Stripe.</p>}
          </form>
        </div>

        <div className="glass card stack enter">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: 22 }}>Clientes · {all.length}</h2>
            {all.length > 0 && (
              <form action={removeClients}>
                <input type="hidden" name="academy_id" value={academy.id} />
                <Submit className="btn danger" pendingText="Borrando…" confirm={`¿Borrar a todos los clientes de ${academy.name}? Se cancelan sus cobros en Stripe y desaparecen de la lista.`}>Borrar todos los clientes</Submit>
              </form>
            )}
          </div>
          <div className="table">
            <table>
              <thead><tr><th>Cliente</th><th>Plan</th><th>Próximo cobro</th><th>Estado</th></tr></thead>
              <tbody>
                {all.map((s) => {
                  const st = statusInfo(s.status, s.cancel_at_period_end);
                  const p = s.plans as { name: string; amount: number } | null;
                  return (
                    <tr key={s.id}>
                      <td><b>{s.student_name}</b><div className="muted small">{s.email}</div></td>
                      <td>{p ? `${p.name} · ${money(p.amount)}` : "—"}</td>
                      <td>{s.status === "canceled" ? "—" : date(s.current_period_end)}</td>
                      <td><span className={`chip ${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
                {all.length === 0 && <tr><td colSpan={4} className="muted" style={{ textAlign: "center", padding: 28 }}>Sin clientes todavía.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
