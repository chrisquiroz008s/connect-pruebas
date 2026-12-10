import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/Brand";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  // Si Supabase manda el enlace mágico a la raíz, lo pasamos al canje de sesión.
  const { code } = await searchParams;
  if (code) redirect(`/auth/callback?code=${encodeURIComponent(code)}&next=/mi-cuenta`);
  return (
    <>
      <TopBar right={<Link className="btn ghost" href="/entrar">Entrar</Link>} />
      <section className="stack enter" style={{ padding: "56px 4px 28px", maxWidth: 760 }}>
        <span className="eyebrow">Cobros automáticos para academias</span>
        <h1>Tus alumnos se inscriben una vez. Connect cobra solo.</h1>
        <p className="muted" style={{ fontSize: 19 }}>
          Sin transferencias por WhatsApp ni Excel. Cada alumno paga su plan semanal o mensual con tarjeta y el dinero llega directo al banco de la academia.
        </p>
      </section>
      <div className="grid">
        <Link href="/academia" className="glass card stack enter" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="eyebrow">Soy academia</span>
          <h2>Panel de la academia</h2>
          <p className="muted">Conecta tus pagos con Stripe, crea tus planes, comparte tu enlace y ve quién está al día.</p>
          <span className="btn" style={{ alignSelf: "flex-start" }}>Abrir panel</span>
        </Link>
        <Link href="/mi-cuenta" className="glass card stack enter" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="eyebrow">Soy alumno</span>
          <h2>Mis suscripciones</h2>
          <p className="muted">Consulta tus planes y tu próximo cobro, cambia tu tarjeta o cancela cuando quieras.</p>
          <span className="btn ghost" style={{ alignSelf: "flex-start" }}>Ver mis suscripciones</span>
        </Link>
      </div>
    </>
  );
}
