# Instalar la panadería para un cliente real (para Linda)

Cada cliente tiene su propio proyecto de Supabase y su propio sitio en Netlify. Así, un problema de uno no toca a los demás.

## 1. Base de datos

1. En supabase.com crea un proyecto **a nombre del cliente** y agrégate como colaboradora.
2. **Authentication > Sign In / Providers:** apaga "Allow new users to sign up".
3. **SQL Editor:** pega todo `supabase/panel.sql` y toca Run.
4. **Authentication > Users > Add user:** crea al dueño con su correo.
5. En el SQL Editor corre la última línea de `panel.sql` con el correo del dueño. Sin esto puede entrar, pero no editar.
6. **Authentication > URL Configuration:** en Site URL pon el dominio, y en Redirect URLs agrega `https://EL-DOMINIO/panel/?clave=nueva`.

## 2. La web

1. Copia el proyecto y cambia `src/data/contenido.json` por el contenido del cliente. Los colores están arriba en `src/styles/site.css` y `src/panel/panel.css`.
2. Cambia el dominio en `astro.config.mjs`, los títulos de `src/i18n/ui.ts`, `public/favicon.svg` y `public/img/compartir.jpg`.
3. En Netlify > Environment variables agrega `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY`. **Nunca la `service_role`.**
4. Publica, entra a `/panel/` con la cuenta del dueño y haz un cambio de prueba completo: precio, foto, publicar y volver atrás.

## Antes de entregar

- [ ] Una cuenta sin permiso no puede publicar.
- [ ] "Olvidé mi contraseña" manda el correo y deja crear otra.
- [ ] El pedido llega al WhatsApp correcto.
- [ ] El dueño hizo un cambio solo, desde su celular, con `docs/GUIA-DEL-DUENO.md`.

## Puntos ciegos

- **El plan gratis de Supabase pausa los proyectos sin uso.** La web sigue mostrando el contenido de la última construcción, pero el panel deja de funcionar hasta reactivarlo. Para un cliente que paga, incluye el plan de pago en la mensualidad.
- **Las fotos de la torta son fijas:** hay 4 cubiertas en `public/img/torta-*.webp`. Si el cliente decora distinto, hay que hacerle las suyas.
- **Un pedido por WhatsApp no aparta el pan solo.** La web no lleva inventario: el negocio debe confirmar por chat.
- **Google y las vistas de enlaces leen la versión construida.** Los cambios del panel se ven al instante para la gente, pero para actualizar esa versión hay que volver a construir en Netlify. Hazlo una vez al mes como parte del mantenimiento.
- **Haz una copia** de `site_published` cada mes. El historial guarda solo las últimas 20 versiones.
- **Deja por escrito** quién paga dominio, Supabase y Netlify, y qué cambios entran en la mensualidad.
- El modo Supabase tiene pruebas automáticas de permisos, pero **todavía no se probó con un proyecto real**. La primera instalación necesita una revisión completa.
