"use client";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { signIn, createPassword, type LoginState } from "@/lib/session-actions";
import { Logo } from "@/components/Brand";

const idle: LoginState = { status: "idle" };

function Button({ children, pending }: { children: React.ReactNode; pending: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button className="btn block" disabled={busy} style={busy ? { opacity: 0.7 } : undefined}>
      {busy ? pending : children}
    </button>
  );
}

// Entrada única de Connect: usuario y contraseña; cada cuenta llega a su panel con una transición.
export function LoginFlow() {
  const [loginState, loginAction] = useActionState(signIn, idle);
  const [createState, createAction] = useActionState(createPassword, idle);
  const [last, setLast] = useState<"login" | "create">("login");
  const [dismissed, setDismissed] = useState<LoginState | null>(null);

  const current = last === "login" ? loginState : createState;
  const done = current.status === "ok" ? current : null;
  const createUser =
    dismissed === current
      ? null
      : current.status === "create"
        ? current.username
        : current.status === "error" && current.step === "create"
          ? current.username || null
          : null;
  const error = dismissed !== current && current.status === "error" ? current.message : null;
  const lastUser = current.status === "error" || current.status === "create" ? current.username || "" : "";
  const submitLogin = (fd: FormData) => {
    setLast("login");
    loginAction(fd);
  };
  const submitCreate = (fd: FormData) => {
    setLast("create");
    createAction(fd);
  };

  return (
    <>
      <div className={`login-wrap${done ? " leaving" : ""}`}>
        <div className="narrow stack" style={{ width: "100%" }}>
          <div className="stack login-head" style={{ alignItems: "center", textAlign: "center", gap: 10 }}>
            <Logo size={56} dark />
            <h1 style={{ fontSize: 44 }}>Connect</h1>
            <p className="muted">Cobros automáticos para academias</p>
          </div>

          {createUser ? (
            <form key="create" action={submitCreate} className="glass card stack login-card">
              <input type="hidden" name="username" value={createUser} />
              <span className="eyebrow">Primera vez</span>
              <h2 style={{ fontSize: 24 }}>Crea tu contraseña</h2>
              <p className="muted small">Usuario: <b style={{ color: "var(--ink)" }}>{createUser}</b>. Escribe el código de activación que te dio Connect y elige tu contraseña.</p>
              {error && <div className="notice err" role="alert">{error}</div>}
              <label>Código de activación<input name="code" required inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" placeholder="6 dígitos que te dio Connect" autoFocus /></label>
              <label>Nueva contraseña<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
              <label>Repite la contraseña<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
              <Button pending="Creando…">Crear contraseña y entrar</Button>
              <button type="button" className="link-btn" onClick={() => setDismissed(current)}>
                Usar otro usuario
              </button>
            </form>
          ) : (
            <form key="login" action={submitLogin} className="glass card stack login-card">
              <h2 style={{ fontSize: 24 }}>Entra a tu cuenta</h2>
              <p className="muted small">Usa el usuario que te dio Connect. Si es tu primera vez, escribe solo tu usuario y te pediremos crear tu contraseña.</p>
              {error && <div className="notice err" role="alert">{error}</div>}
              <label>Usuario<input name="username" required defaultValue={lastUser} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="tu-academia" /></label>
              <label>Contraseña<input name="password" type="password" autoComplete="current-password" /></label>
              <Button pending="Entrando…">Entrar</Button>
            </form>
          )}

          <p className="muted small login-foot" style={{ textAlign: "center" }}>
            ¿Eres alumno? <a href="/mi-cuenta">Ver mis suscripciones</a>
          </p>
        </div>
      </div>
      {done && done.status === "ok" && <Welcome name={done.name} to={done.to} role={done.role} />}
    </>
  );
}

// Transición: el logo crece, saluda y el fondo pasa al color del panel antes de abrirlo.
function Welcome({ name, to, role }: { name: string; to: string; role: "admin" | "academy" }) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch(to);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => router.push(to), reduce ? 150 : 1500);
    return () => clearTimeout(t);
  }, [router, to]);
  return (
    <div className={`welcome ${role}`} role="status" aria-live="polite">
      <div className="welcome-inner">
        <span className="welcome-logo"><Logo size={72} dark={role === "admin"} /></span>
        <span className="welcome-hi">{role === "admin" ? "Bienvenido" : "Hola,"}</span>
        <b className="welcome-name">{name}</b>
      </div>
    </div>
  );
}
