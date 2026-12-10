import { redirect } from "next/navigation";
import { currentUser } from "@/lib/supabase/server";
import { TopBar, TestBanner } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { sendMagicLink } from "./actions";

export default async function EntrarAlumno({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if ((await currentUser())?.email) redirect("/mi-cuenta");
  return (
    <>
      <TopBar subtitle="Mis suscripciones" />
      <TestBanner />
      <div className="narrow" style={{ paddingTop: 48 }}>
        {sp.enviado ? (
          <div className="glass card stack enter">
            <span className="eyebrow">Revisa tu correo</span>
            <h1 style={{ fontSize: 30 }}>Te mandamos un enlace</h1>
            <p className="muted">Abre el correo que llegó a <b>{sp.email}</b> y pícale al enlace para entrar. Ábrelo en este mismo navegador. Si no lo ves, revisa en spam.</p>
          </div>
        ) : (
          <form action={sendMagicLink} className="glass card stack enter">
            <span className="eyebrow">Mis suscripciones</span>
            <h1 style={{ fontSize: 30 }}>Entra con tu correo</h1>
            <p className="muted small">Usa el mismo correo con el que te inscribiste. Te mandamos un enlace para entrar, sin contraseña.</p>
            {sp.error && <div className="notice err">{sp.error}</div>}
            <label>Correo<input name="email" type="email" required defaultValue={sp.email} placeholder="ana@correo.com" /></label>
            <Submit className="btn block" pendingText="Enviando…">Mandarme el enlace</Submit>
          </form>
        )}
      </div>
    </>
  );
}
