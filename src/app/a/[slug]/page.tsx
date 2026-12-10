import { notFound } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { money, per, serviceFee, totalWithFee } from "@/lib/format";
import { TopBar, TestBanner } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { startCheckout } from "./actions";

export default async function AcademyPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const supabase = db();
  const { data: academy } = await supabase.from("academies").select("id, name, slug, description, charges_enabled").eq("slug", slug).maybeSingle();
  if (!academy) notFound();
  const { data: plans } = await supabase.from("plans").select("id, name, description, amount, interval").eq("academy_id", academy.id).eq("active", true).order("amount");
  const list = plans || [];
  const ready = academy.charges_enabled && list.length > 0;

  return (
    <>
      <TopBar subtitle="Inscripción con pago automático" />
      <TestBanner />
      <div className="narrow stack" style={{ paddingTop: 28 }}>
        <div className="hero-card stack enter" style={{ gap: 8, minHeight: 210, justifyContent: "flex-end" }}>
          <span className="chip" style={{ alignSelf: "flex-start", background: "rgba(255,255,255,.2)", color: "#fff" }}>Te invitaron a inscribirte</span>
          <h1 style={{ fontSize: 34 }}>{academy.name}</h1>
          {academy.description && <p style={{ opacity: 0.92 }}>{academy.description}</p>}
        </div>

        {sp.error && <div className="notice err">{sp.error}</div>}

        {!ready ? (
          <div className="glass card enter"><p className="muted">Esta academia todavía está preparando sus planes. Vuelve a intentarlo pronto.</p></div>
        ) : (
          <form action={startCheckout} className="stack enter">
            <input type="hidden" name="slug" value={academy.slug} />
            <h2>Elige tu plan</h2>
            {list.map((p, i) => (
              <label key={p.id} className="plan glass">
                <input type="radio" name="plan_id" value={p.id} defaultChecked={i === 0} required />
                <span style={{ flex: 1 }}>
                  <b style={{ fontSize: 17, color: "var(--ink)" }}>{p.name}</b>
                  {p.description && <span className="muted" style={{ display: "block", fontWeight: 500 }}>{p.description}</span>}
                </span>
                <span style={{ textAlign: "right" }}>
                  <b style={{ fontSize: 20, color: "var(--ink)" }}>{money(totalWithFee(p.amount))}</b>
                  <span className="muted" style={{ display: "block", fontWeight: 500 }}>{per(p.interval)}</span>
                  <span className="muted small" style={{ display: "block", fontWeight: 500 }}>{money(p.amount)} + {money(serviceFee(p.amount))} servicio</span>
                </span>
              </label>
            ))}

            <div className="glass card stack">
              <h3>Tus datos</h3>
              <label>Nombre del alumno<input name="student_name" required placeholder="Ana Gómez" /></label>
              <label>WhatsApp<input name="phone" type="tel" placeholder="+52 644 123 4567" /></label>
              <label>Correo para recibos<input name="email" type="email" required placeholder="ana@correo.com" /></label>
            </div>

            <Submit className="btn stripe block" pendingText="Abriendo pago seguro…">Continuar al pago seguro</Submit>
            <p className="muted small" style={{ textAlign: "center" }}>
              El precio incluye un cargo por servicio del pago en línea. El pago lo procesa Stripe. Se cobra automáticamente en cada periodo hasta que canceles. Ni Connect ni la academia ven tu tarjeta.
            </p>
          </form>
        )}
      </div>
    </>
  );
}
