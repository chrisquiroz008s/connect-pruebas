import { redirect } from "next/navigation";

// La entrada de administradores ahora es la misma que la de las academias.
export default function AdminLogin() {
  redirect("/");
}
