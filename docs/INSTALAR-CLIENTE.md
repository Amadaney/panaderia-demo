# Instalar la panadería para un cliente real (para Linda)

Cada cliente tiene su propio proyecto de Supabase y su propio sitio en Netlify. Así, un problema de uno no toca a los demás.

## 1. Base de datos

1. En supabase.com crea un proyecto **a nombre del cliente** y agrégate como colaboradora.
2. **Authentication > Sign In / Providers:** apaga "Allow new users to sign up".
3. **SQL Editor:** pega todo `supabase/panel.sql` y toca Run.
   Si Supabase avisa que hay operaciones destructivas, es por los `drop policy` que dejan correrlo dos veces: confirma.
4. **Authentication > Users > Add user:** crea al dueño con su correo y una contraseña temporal, y marca "Auto Confirm User". Sin confirmar, no podrá entrar.
5. En una consulta nueva del SQL Editor corre la última línea de `panel.sql`, sin los `--` y con el correo del dueño en minúsculas. **Tiene que salir una fila.** Si no sale, el panel le dirá que no tiene permiso.
6. **Authentication > URL Configuration:** en Site URL pon el dominio, y en Redirect URLs agrega `https://EL-DOMINIO/panel/?clave=nueva`, tal cual.
7. **Correo para "Olvidé mi contraseña":** sin un correo propio, Supabase solo escribe a miembros de la organización y máximo 2 veces por hora. El panel no puede avisar si no se envió. Configura un SMTP del cliente en **Authentication > SMTP**, o confirma que el dueño es miembro de la organización con ese mismo correo.

## 2. La web

1. Copia el proyecto y cambia `src/data/contenido.json` por el contenido del cliente. Los colores están arriba en `src/styles/site.css` y `src/panel/panel.css`.
2. Cambia el dominio en `astro.config.mjs`, los títulos de `src/i18n/ui.ts`, el título de `src/pages/panel/index.astro` y de `src/components/Credits.astro`, `public/favicon.svg` y `public/img/compartir.jpg`.
3. En Netlify > Environment variables agrega `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` (Supabase > **Settings > API Keys**). En la segunda va la clave **publishable** (`sb_publishable_…`): las `anon` antiguas se retiran a inicios de 2027. **Nunca la `secret` ni la `service_role`.**
   La web las lee al construirse: si las agregas o cambias, vuelve a publicar. Si el panel dice "Esto es una demo", faltan.
4. Publica, entra a `/panel/` con la cuenta del dueño y haz un cambio de prueba completo: precio, foto, publicar y volver atrás.
5. Quita los avisos de demo: `demo` y `metaDescription` en `src/i18n/ui.ts`, y cambia los créditos en `src/components/Credits.astro` si usas otras fotos.

## Antes de entregar

- [ ] Una cuenta sin permiso no puede entrar al panel, y la de prueba quedó borrada.
- [ ] "Olvidé mi contraseña" manda el correo **al dueño** (no solo a ti) y deja crear otra.
- [ ] El pedido llega al WhatsApp correcto.
- [ ] El dueño hizo un cambio solo, desde su celular, con `docs/GUIA-DEL-DUENO.md`.

## Puntos ciegos

- **El plan gratis de Supabase pausa los proyectos con poco uso en 7 días.** Avisa antes por correo y se puede reactivar durante un año. La web sigue mostrando el contenido de la última construcción, pero el panel deja de funcionar hasta reactivarlo. Para un cliente que paga, incluye el plan de pago en la mensualidad.
- **Las fotos de la torta son fijas:** hay 4 cubiertas en `public/img/torta-*.webp`. Si el cliente decora distinto, hay que hacerle las suyas.
- **Un pedido por WhatsApp no aparta el pan solo.** La web no lleva inventario: el negocio debe confirmar por chat.
- **Google y las vistas de enlaces leen la versión construida.** Los cambios del panel se ven al instante para la gente, pero para actualizar esa versión hay que volver a construir en Netlify. Hazlo una vez al mes como parte del mantenimiento.
- **Haz una copia** de `site_published` cada mes. El historial guarda solo las últimas 20 versiones.
- **Deja por escrito** quién paga dominio, Supabase y Netlify, y qué cambios entran en la mensualidad.
- **Dos personas a la vez comparten un solo borrador.** Al publicar, el panel avisa si la otra se adelantó, pero mientras escriben gana el último guardado.
- **Qué está probado (25 dic 2026):** el panel completo en Chrome con la librería real de Supabase y `panel.sql` en un Postgres real, pero con el inicio de sesión, las fotos y el correo **simulados** (`tests/supabase-local.ts`). **Falta un proyecto real de Supabase:** la primera instalación necesita una revisión completa con la lista de arriba.
