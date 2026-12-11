# Connect

Cobros automáticos (suscripciones semanales o mensuales) para academias de baile, gimnasia y deporte.
Next.js + Supabase + Stripe Connect (cuentas conectadas (Accounts v2, con dashboard completo de Stripe)), en **modo de prueba**.

## Qué hace (3 pantallas)

- **Connect, administración** (`/connect`, estilo negro): Connect ve cuántas academias hay y cuántas
  ya están conectadas a Stripe, da de alta academias (cada una recibe un **usuario** y un **código de activación**), edita, desactiva o borra academias,
  diseña y edita los planes de cada academia (solo cuando su Stripe ya puede cobrar; si cambias un precio, los clientes actuales conservan el suyo), ve sus clientes, restablece contraseñas y puede borrar los clientes de una academia.
- **Entrada única** (`/`): administradores y academias entran con usuario y contraseña, y cada quien llega a su panel con una transición. La primera vez, la academia escribe su usuario y el código de activación que le dio Connect, y crea su contraseña.
- **Academia** (`/academia`): ve sus planes (sin poder editarlos).
  Luego pulsa **Conectar con Stripe** y llena el formulario de Stripe. Al terminar ve su panel: sus clientes, su enlace para
  compartir y un indicador discreto "Stripe conectado" en la esquina. No puede crear ni cambiar planes, ni agregar clientes.
- **Cliente** (`/a/<academia>` y `/mi-cuenta`): elige un plan, deja sus datos y paga en el checkout de Stripe con cobro automático.
  En `/mi-cuenta` entra con enlace mágico a su correo, ve su próximo cobro, cambia su tarjeta o cancela.
- El dinero va directo a la cuenta de Stripe de cada academia. Connect nunca ve tarjetas.
- **Comisión de Connect**: en cada cobro Connect se lleva un % del precio del plan (3% por defecto, editable por academia en el
  panel de Connect) como *application fee* de Stripe. El alumno paga el plan más el cargo por servicio (comisiones de Stripe) y
  la academia recibe el precio del plan menos la comisión de Connect. Ej.: plan de $500 → academia $485, Connect $15.
  Como Stripe aplica el % sobre el total de la factura, la app lo convierte para que equivalga al % del plan (puede variar unos
  centavos). Cambiar la comisión aplica a inscripciones nuevas; para los clientes actuales hay un botón en el panel de Connect.

## Puesta en marcha

### 1. Supabase
1. Crea un proyecto en tu organización nueva (no en pretty-formula).
2. **SQL Editor › New query**: pega `supabase/schema.sql` y pulsa **Run** (si tu base ya existía, vuelve a correrlo: solo agrega lo nuevo).
3. **Project Settings › API**: copia `Project URL`, la `anon` key y la `service_role` key.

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

### 4. Primer administrador
En tu computadora, dentro del repo: `node scripts/crear-admin.mjs admin TU-CONTRASEÑA`. Copia el SQL que imprime y córrelo en
**Supabase › SQL Editor**. La contraseña no se guarda en texto plano. (Sirve también para cambiarla después.)

### 5. Probar
1. Entra a `/` con tu usuario de administrador y da de alta una academia. Copia la invitación con su usuario y código.
2. En otra ventana (o incógnito) abre `/`, escribe ese usuario y el código, crea la contraseña y pulsa **Conectar con Stripe**.
   En modo de prueba, Stripe te deja llenar el formulario con datos de prueba.
3. De vuelta en `/connect`, abre la academia y crea un plan (p. ej. $600 al mes).
4. Abre el enlace de inscripción, inscribe a un alumno y paga con `4242 4242 4242 4242`, cualquier fecha futura y CVC.
5. El alumno aparece en el panel de la academia y en el de Connect. Entra a `/mi-cuenta` con el correo del alumno para ver su panel.

## Local
```bash
cp .env.example .env.local   # y llénalo
npm install
npm run dev
# webhooks en local: stripe listen --forward-connect-to localhost:3000/api/stripe/webhook
```

## Notas
- Las sesiones de administradores y academias son una cookie firmada con una clave derivada de `SUPABASE_SERVICE_ROLE_KEY`
  (o de `SESSION_SECRET` si la defines). Si restableces una contraseña, sus sesiones abiertas se cierran.
- Manda el usuario de cada academia solo a esa academia: mientras no cree su contraseña, quien tenga el usuario puede crearla.
- Todas las lecturas y escrituras a la base de datos pasan por el servidor con la service role key.
  RLS está activado sin políticas, así que nadie puede leer las tablas desde el navegador.
- Antes de producción: volver a activar la confirmación de correo (el panel del alumno se basa en su correo),
  aviso de privacidad y términos, y revisar las tarifas vigentes de Stripe.
