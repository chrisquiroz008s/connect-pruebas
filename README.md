# Connect

Cobros automáticos (suscripciones semanales o mensuales) para academias de baile, gimnasia y deporte.
Next.js + Supabase + Stripe Connect (cuentas conectadas (Accounts v2, con dashboard completo de Stripe)), en **modo de prueba**.

## Qué hace

- **Academia** (`/academia`): crea su cuenta, conecta sus pagos con Stripe (RFC, INE y CLABE en el formulario de Stripe),
  crea planes semanales o mensuales, copia su enlace o lo manda por WhatsApp, ve sus suscriptores y puede darlos de baja.
  No puede agregar alumnos a mano.
- **Cliente** (`/a/<academia>`): elige un plan, deja sus datos y paga en el checkout de Stripe. Queda suscrito con cobro automático.
- **Mis suscripciones** (`/mi-cuenta`): el alumno entra con el mismo correo, ve sus planes y su próximo cobro,
  cambia su tarjeta en el portal de Stripe o cancela.
- El dinero va directo a la cuenta de Stripe de cada academia. Connect nunca ve tarjetas ni toca el dinero.

## Puesta en marcha

### 1. Supabase
1. Crea un proyecto en tu organización nueva (no en pretty-formula).
2. **SQL Editor › New query**: pega `supabase/schema.sql` y pulsa **Run**.
3. **Authentication › Providers › Email**: para pruebas, desactiva **Confirm email** (así no dependes de correos).
4. **Project Settings › API**: copia `Project URL`, la `anon` key y la `service_role` key.

### 2. Vercel
1. **Add New › Project** e importa este repositorio.
2. En **Environment Variables** agrega (ver `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `STRIPE_SECRET_KEY` = tu `sk_test_...` (pégala **solo aquí**, nunca en el código ni en un chat)
   - `NEXT_PUBLIC_SITE_URL` = la URL que te da Vercel, p. ej. `https://connect-app.vercel.app`
   - `STRIPE_WEBHOOK_SECRET` (paso 3; puedes desplegar primero sin ella)
3. **Deploy**.

### 3. Stripe (modo de prueba)
1. **Connect**: en el dashboard de prueba, abre Connect y completa el perfil de plataforma si te lo pide.
2. **Developers › Webhooks › Add endpoint**:
   - URL: `https://TU-APP.vercel.app/api/stripe/webhook`
   - Marca **Escuchar eventos en cuentas conectadas** (Connected accounts).
   - Eventos: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
     `customer.subscription.deleted`, `account.updated`.
3. Copia el **Signing secret** (`whsec_...`) a `STRIPE_WEBHOOK_SECRET` en Vercel y vuelve a desplegar.

### 4. Probar
1. Entra a `/academia`, crea tu cuenta y tu academia.
2. **Conectar pagos**: en modo de prueba, Stripe te deja llenar el formulario con datos de prueba.
3. Crea un plan (p. ej. $600 al mes) y copia tu enlace.
4. Abre el enlace en otra ventana, inscribe a un alumno y paga con `4242 4242 4242 4242`, cualquier fecha futura y CVC.
5. El alumno aparece en el panel de la academia. Entra a `/mi-cuenta` con el correo del alumno para ver su panel.

## Local
```bash
cp .env.example .env.local   # y llénalo
npm install
npm run dev
# webhooks en local: stripe listen --forward-connect-to localhost:3000/api/stripe/webhook
```

## Notas
- Todas las lecturas y escrituras a la base de datos pasan por el servidor con la service role key.
  RLS está activado sin políticas, así que nadie puede leer las tablas desde el navegador.
- Antes de producción: volver a activar la confirmación de correo (el panel del alumno se basa en su correo),
  aviso de privacidad y términos, y revisar las tarifas vigentes de Stripe.
