import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/stripe";
import { accountCanCharge } from "@/lib/connect";
import { money, per, totalWithFee, date, statusInfo, academyNet, connectCut, cutFromInvoicePercent, invoiceFeePercent } from "@/lib/format";
import { TopBar, LogoutButton } from "@/components/Brand";
import { CopyButton } from "@/components/CopyButton";
import { Submit } from "@/components/Submit";
import { createPlan, archivePlan, updatePlan, resetPassword, regenerateCode, removeClients, updateAcademy, setAcademyActive, deleteAcademy, applyFeeToCurrent } from "../../actions";
import { MAX_ACTIVATION_ATTEMPTS } from "@/lib/auth";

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
    supabase.from("accounts").select("username, password_hash, password_set_at, activation_code, activation_attempts").eq("academy_id", academy.id).eq("role", "academy").maybeSingle(),
    supabase.from("plans").select("*").eq("academy_id", academy.id).eq("active", true).order("amount"),
    supabase.from("subscriptions").select("*, plans(name, amount, interval)").eq("academy_id", academy.id).order("created_at", { ascending: false }),
  ]);
  const link = `${siteUrl()}/a/${academy.slug}`;
  const fee = Number(academy.platform_fee_percent ?? 0);
  // Clientes activos cuya comisión no coincide con la actual de la academia.
  const pendingFee = (subs || []).filter((s) => {
    if (!["active", "trialing", "past_due", "unpaid"].includes(s.status)) return false;
    const base = s.amount ?? (s.plans as { amount: number } | null)?.amount;
    return !!base && Number(s.application_fee_percent ?? 0) !== invoiceFeePercent(base, fee);
  }).length;
  const loginUrl = `${siteUrl()}/`;
  const all = subs || [];
  const stripeLabel = chargesEnabled ? "Conectada y lista para cobrar" : academy.stripe_account_id ? "Empezó su registro, falta terminar o Stripe está revisando" : "Todavía no conecta Stripe";
  const codeLocked = !!account && !account.password_hash && (!account.activation_code || account.activation_attempts >= MAX_ACTIVATION_ATTEMPTS);
  const invite = account && !account.password_hash && !codeLocked
    ? `Hola, ya tienes acceso a Connect para ${academy.name}.\nEntra a ${loginUrl}\nUsuario: ${account.username}\nCódigo de activación: ${account.activation_code}\nLa primera vez escribes tu usuario, el código y creas tu contraseña. Después conectas tu cuenta de Stripe.`
    : account
      ? `Entra a Connect en ${loginUrl}\nUsuario: ${account.username}`
      : "";

  return (
    <>
      <TopBar dark href="/connect" subtitle="Administración" right={<><Link className="btn ghost" href="/connect">Academias</Link><LogoutButton /></>} />
      <div className="stack cascade" style={{ paddingTop: 28, gap: 18 }}>
        <div className="stack enter" style={{ gap: 6 }}>
          <Link href="/connect" className="small muted" style={{ textDecoration: "none" }}>‹ Todas las academias</Link>
          <div className="row" style={{ gap: 10 }}>
            <h1 style={{ fontSize: 40 }}>{academy.name}</h1>
            {!academy.active && <span className="chip off">Desactivada</span>}
          </div>
          {academy.description && <p className="muted">{academy.description}</p>}
        </div>

        {sp.nuevo && account && (
          <div className="notice ok">
            Academia dada de alta. Mándale la invitación con su usuario <b>{account.username}</b> y su código de activación. Ella crea su contraseña y conecta Stripe.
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
                {!account.password_hash && (
                  <div className="row">
                    <span className="muted small">Código de activación</span>
                    {codeLocked ? <span className="chip warn">Bloqueado por intentos</span> : <span className="code" style={{ letterSpacing: ".2em", fontWeight: 700 }}>{account.activation_code}</span>}
                    <form action={regenerateCode}>
                      <input type="hidden" name="academy_id" value={academy.id} />
                      <Submit className="btn danger" pendingText="…" confirm="¿Generar un código nuevo? El anterior deja de servir.">Nuevo código</Submit>
                    </form>
                  </div>
                )}
                <div className="row">
                  <CopyButton text={invite} label="Copiar invitación" />
                  {account.password_hash && (
                    <form action={resetPassword}>
                      <input type="hidden" name="academy_id" value={academy.id} />
                      <Submit className="btn danger" pendingText="…" confirm="¿Restablecer la contraseña? Se genera un código de activación nuevo y la academia tendrá que crear otra contraseña.">Restablecer contraseña</Submit>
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
                  <div className="muted small">
                    Precio {money(p.amount)} {per(p.interval)} · la academia recibe {money(academyNet(p.amount, fee))} · Connect gana {money(connectCut(p.amount, fee))} · el alumno paga {money(totalWithFee(p.amount))}
                  </div>
                </div>
                <form action={archivePlan}>
                  <input type="hidden" name="academy_id" value={academy.id} />
                  <input type="hidden" name="id" value={p.id} />
                  <Submit className="btn danger" pendingText="…" confirm={`¿Quitar el plan ${p.name}? Los alumnos que ya lo tienen siguen pagándolo.`}>Quitar</Submit>
                </form>
                <details className="edit-plan">
                  <summary className="btn ghost" style={{ height: 38, fontSize: 14 }}>Editar</summary>
                  <form action={updatePlan} className="stack" style={{ marginTop: 12 }}>
                    <input type="hidden" name="academy_id" value={academy.id} />
                    <input type="hidden" name="id" value={p.id} />
                    <label>Nombre<input name="name" required defaultValue={p.name} /></label>
                    <label>Descripción (opcional)<input name="description" defaultValue={p.description || ""} /></label>
                    <label>Precio {per(p.interval)} (MXN)<input name="amount" type="number" min="10" step="1" required defaultValue={p.amount / 100} /></label>
                    <p className="muted small">Si cambias el precio, los nuevos inscritos pagan el precio nuevo. Quienes ya están suscritos siguen pagando su precio actual.</p>
                    <Submit className="btn" pendingText="Guardando en Stripe…">Guardar cambios</Submit>
                  </form>
                </details>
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
            {pendingFee > 0 && academy.stripe_account_id && (
              <form action={applyFeeToCurrent}>
                <input type="hidden" name="academy_id" value={academy.id} />
                <Submit className="btn ghost" pendingText="Aplicando…" confirm={`¿Cobrar ${fee}% de comisión a ${pendingFee} ${pendingFee === 1 ? "cliente actual" : "clientes actuales"}? Aplica desde su siguiente cobro; ellos pagan lo mismo, la academia recibe ${fee}% menos.`}>
                  Aplicar {fee}% a {pendingFee} {pendingFee === 1 ? "cliente actual" : "clientes actuales"}
                </Submit>
              </form>
            )}
            {all.length > 0 && (
              <form action={removeClients}>
                <input type="hidden" name="academy_id" value={academy.id} />
                <Submit className="btn danger" pendingText="Borrando…" confirm={`¿Borrar a todos los clientes de ${academy.name}? Se cancelan sus cobros en Stripe y desaparecen de la lista.`}>Borrar todos los clientes</Submit>
              </form>
            )}
          </div>
          <div className="table">
            <table>
              <thead><tr><th>Cliente</th><th>Plan</th><th>Connect gana</th><th>Próximo cobro</th><th>Estado</th></tr></thead>
              <tbody>
                {all.map((s) => {
                  const st = statusInfo(s.status, s.cancel_at_period_end);
                  const p = s.plans as { name: string; amount: number } | null;
                  return (
                    <tr key={s.id}>
                      <td><b>{s.student_name}</b><div className="muted small">{s.email}</div></td>
                      <td>{p ? `${p.name} · ${money(s.amount ?? p.amount)}` : "—"}</td>
                      <td>{p && s.application_fee_percent ? money(cutFromInvoicePercent(s.amount ?? p.amount, s.application_fee_percent)) : <span className="muted">Sin comisión</span>}</td>
                      <td>{s.status === "canceled" ? "—" : date(s.current_period_end)}</td>
                      <td><span className={`chip ${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
                {all.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 28 }}>Sin clientes todavía.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="admin-split">
          <form action={updateAcademy} className="glass card stack enter">
            <input type="hidden" name="academy_id" value={academy.id} />
            <h2 style={{ fontSize: 22 }}>Datos de la academia</h2>
            <label>Nombre<input name="name" required defaultValue={academy.name} /></label>
            <label>Descripción corta<input name="description" defaultValue={academy.description || ""} /></label>
            <label>Correo de la academia<input name="email" type="email" defaultValue={academy.contact_email || ""} /></label>
            <label>Comisión de Connect (% del precio del plan)<input name="fee_percent" type="number" min="0" max="30" step="0.01" defaultValue={fee} /></label>
            <p className="muted small">Si cambias la comisión, aplica a las inscripciones nuevas. Para los clientes que ya pagan, usa el botón de abajo.</p>
            <label>Usuario para entrar<input name="username" required autoCapitalize="none" spellCheck={false} defaultValue={account?.username || ""} /></label>
            <p className="muted small">El enlace de inscripción no cambia aunque cambies el nombre. Si cambias el usuario, avísale a la academia.</p>
            <Submit className="btn" pendingText="Guardando…">Guardar datos</Submit>
          </form>

          <div className="glass card stack enter">
            <h2 style={{ fontSize: 22 }}>Zona de cuidado</h2>
            <form action={setAcademyActive} className="stack" style={{ gap: 8 }}>
              <input type="hidden" name="academy_id" value={academy.id} />
              <input type="hidden" name="active" value={academy.active ? "0" : "1"} />
              <p className="muted small">
                {academy.active
                  ? "Al desactivarla, la academia ya no puede entrar y su página no acepta inscripciones nuevas. Sus clientes actuales siguen pagando normal."
                  : "Está desactivada. Al activarla de nuevo, puede entrar y recibir inscripciones."}
              </p>
              <Submit className={academy.active ? "btn danger" : "btn"} pendingText="…" confirm={academy.active ? `¿Desactivar ${academy.name}?` : undefined}>
                {academy.active ? "Desactivar academia" : "Activar academia"}
              </Submit>
            </form>
            <form action={deleteAcademy} className="stack" style={{ gap: 8, borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 14 }}>
              <input type="hidden" name="academy_id" value={academy.id} />
              <p className="muted small">Borrar quita la academia, su usuario, sus planes y su lista de clientes de Connect. Solo se puede si no tiene clientes con cobros activos. Su cuenta de Stripe no se borra.</p>
              <label>Escribe <b style={{ color: "var(--ink)" }}>{academy.name}</b> para confirmar<input name="confirm_name" required autoComplete="off" /></label>
              <Submit className="btn danger" pendingText="Borrando…" confirm={`¿Borrar ${academy.name} de Connect? No se puede deshacer.`}>Borrar academia</Submit>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
