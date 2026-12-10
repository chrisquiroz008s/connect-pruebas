import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { signIn, signUp } from "./actions";

export default async function Entrar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next || "/";
  const crear = sp.modo === "crear";
  const forAcademy = next.startsWith("/academia");
  if (next.startsWith("/mi-cuenta")) redirect("/mi-cuenta/entrar");
  const other = `/entrar?next=${encodeURIComponent(next)}${crear ? "" : "&modo=crear"}`;
  return (
    <>
      <TopBar />
      <div className="narrow" style={{ paddingTop: 48 }}>
        <form action={crear ? signUp : signIn} className="glass card stack enter">
          <span className="eyebrow">{forAcademy ? "Panel de la academia" : "Mis suscripciones"}</span>
          <h2>{crear ? "Crea tu cuenta" : "Entra a tu cuenta"}</h2>
          {!forAcademy && (
            <p className="muted small">Usa el mismo correo con el que te suscribiste para ver tus planes.</p>
          )}
          {sp.error && <div className="notice err">{sp.error}</div>}
          {sp.ok && <div className="notice ok">{sp.ok}</div>}
          <input type="hidden" name="next" value={next} />
          <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
          <label>Contraseña<input name="password" type="password" required minLength={6} autoComplete={crear ? "new-password" : "current-password"} /></label>
          <Submit className="btn block">{crear ? "Crear cuenta" : "Entrar"}</Submit>
          <Link href={other} className="small" style={{ textAlign: "center" }}>
            {crear ? "¿Ya tienes cuenta? Entra" : "¿No tienes cuenta? Créala"}
          </Link>
        </form>
      </div>
    </>
  );
}
