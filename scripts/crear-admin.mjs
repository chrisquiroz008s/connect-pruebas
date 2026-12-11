// Genera el SQL para crear (o cambiar la contraseña de) un administrador de Connect.
// Uso: node scripts/crear-admin.mjs <usuario> <contraseña>
// Pega el resultado en Supabase › SQL Editor. La contraseña nunca se guarda en texto plano.
import { randomBytes, scryptSync } from "node:crypto";

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 8) {
  console.error("Uso: node scripts/crear-admin.mjs <usuario> <contraseña de 8+ caracteres>");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = `s1$${salt.toString("base64")}$${scryptSync(password, salt, 64).toString("base64")}`;
const u = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
console.log(`insert into public.accounts (username, role, password_hash, password_set_at)
values ('${u}', 'admin', '${hash}', now())
on conflict (username) do update set password_hash = excluded.password_hash, password_set_at = now();`);
