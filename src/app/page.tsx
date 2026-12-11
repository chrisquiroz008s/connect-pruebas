import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Brand";
import { Submit } from "@/components/Submit";
import { currentAccount, normalizeUsername } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { checkUser, createPassword, login } from "@/lib/session-actions";

// Inicio de Connect para academias: usuario que les dio Connect y su contraseña.
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // Si Supabase manda el enlace mágico del alumno a la raíz, lo pasamos al canje de sesión.
  if (sp.code) redirect(`/auth/callback?code=${encodeURIComponent(sp.code)}&next=/mi-cuenta`);

  const acc = await currentAccount();
  if (acc?.role === "academy") redirect("/academia");

  const username = normalizeUsername(sp.u);
  let step: "user" | "password" | "create" = "user";
  if (username) {
    const { data } = await db().from("accounts").select("password_hash").eq("username", username).eq("role", "academy").maybeSingle();
    if (data) step = data.password_hash ? "password" : "create";
  }

  return (
    <div className="login-wrap">
      <div className="narrow stack" style={{ width: "100%" }}>
        <div className="stack enter" style={{ alignItems: "center", textAlign: "center", gap: 10 }}>
          <Logo size={56} />
          <h1 style={{ fontSize: 44 }}>Connect</h1>
          <p className="muted">Panel para academias</p>
        </div>

        {step === "user" && (
          <form action={checkUser} className="glass card stack enter">
            <input type="hidden" name="role" value="academy" />
            <h2 style={{ fontSize: 24 }}>Entra a tu academia</h2>
            <p className="muted small">Ingresa el usuario que te proporcionó Connect.</p>
            {sp.error && <div className="notice err">{sp.error}</div>}
            <label>Usuario<input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="tu-academia" /></label>
            <Submit className="btn block">Continuar</Submit>
          </form>
        )}

        {step === "password" && (
          <form action={login} className="glass card stack enter">
            <input type="hidden" name="role" value="academy" />
            <input type="hidden" name="username" value={username} />
            <h2 style={{ fontSize: 24 }}>Escribe tu contraseña</h2>
            <p className="muted small">Usuario: <b>{username}</b></p>
            {sp.error && <div className="notice err">{sp.error}</div>}
            <label>Contraseña<input name="password" type="password" required autoComplete="current-password" autoFocus /></label>
            <Submit className="btn block">Entrar</Submit>
            <Link href="/" className="small" style={{ textAlign: "center" }}>Usar otro usuario</Link>
          </form>
        )}

        {step === "create" && (
          <form action={createPassword} className="glass card stack enter">
            <input type="hidden" name="username" value={username} />
            <span className="eyebrow">Primera vez</span>
            <h2 style={{ fontSize: 24 }}>Crea tu contraseña</h2>
            <p className="muted small">Usuario: <b>{username}</b>. Esta contraseña será la tuya para entrar de ahora en adelante.</p>
            {sp.error && <div className="notice err">{sp.error}</div>}
            <label>Nueva contraseña<input name="password" type="password" required minLength={8} autoComplete="new-password" autoFocus /></label>
            <label>Repite la contraseña<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
            <Submit className="btn block">Crear contraseña y entrar</Submit>
            <Link href="/" className="small" style={{ textAlign: "center" }}>Usar otro usuario</Link>
          </form>
        )}

        <p className="muted small enter" style={{ textAlign: "center" }}>
          ¿Eres alumno? <Link href="/mi-cuenta">Ver mis suscripciones</Link>
        </p>
      </div>
    </div>
  );
}
