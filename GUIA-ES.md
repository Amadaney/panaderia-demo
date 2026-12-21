# Guía del código (para Linda)

Para que puedas cambiarla y defenderla en una entrevista. Léela con el código abierto al lado.

## La idea en una frase

Todo lo que el dueño puede cambiar es **un solo documento JSON**. La web lo dibuja, el panel lo edita y "Publicar" reemplaza el que está en línea.

## El camino de un cambio

1. El dueño cambia un precio. El panel (`src/panel/App.tsx`) guarda un **borrador** medio segundo después.
2. El panel manda ese borrador a la vista previa, que es la web de verdad dentro de un `iframe`, con `postMessage`. Solo acepta mensajes de su mismo sitio.
3. Al publicar, `problems()` busca errores y `changes()` arma la lista de cambios.
4. `publish()` guarda el documento nuevo y una copia en el historial.
5. La web abierta recibe el contenido y `src/scripts/site.ts` redibuja **solo las partes distintas**.

## Qué archivo abrir

| Quiero cambiar... | Archivo |
|---|---|
| Contenido inicial | `src/data/contenido.json` |
| Etiquetas fijas ("Agregar", "Pedido") | `src/i18n/ui.ts` |
| Cómo se ve un pan, la mesa o una promo | `src/lib/render.ts` y `src/styles/site.css` |
| Reglas de días, horas, tortas, promos y precios | `src/lib/rules.ts` |
| Mensaje de WhatsApp | `src/lib/cart.ts` |
| Una pantalla del panel | `src/panel/screens.tsx` |
| Permisos de la base | `supabase/panel.sql` |

## Preguntas que te pueden hacer

- **¿Cómo vuelve solo un pan que se acabó?** No guardo "agotado: sí", guardo la **fecha** en que se acabó (`goneOn`). Mañana esa fecha ya no es hoy, y el pan aparece otra vez sin que nadie toque nada.
- **¿Qué pasa si cambian de día con panes en el pedido?** Los que no salen ese día se quedan en la lista, apagados y sin cobrarse. Así nadie pierde su pedido por curiosear.
- **¿Qué hora usa la web?** La de Cuenca, aunque la abran desde otro país (`localNow`).
- **¿Por qué estático y no un servidor?** Carga rápido, cuesta casi nada y si la base se cae la tienda se sigue viendo.
- **¿Cómo evitas que alguien edite sin permiso?** Los permisos están en la base (RLS), no en el botón. Aunque alguien copie la clave pública, Postgres rechaza el cambio. Hay pruebas que lo intentan.
- **¿Y si dos personas publican a la vez?** Cada publicación dice qué versión tenía. Si ya hay otra más nueva, la segunda recibe un aviso y no pisa nada.
- **¿Y si el dueño escribe HTML o un enlace raro?** `esc()` lo muestra como texto y `safeUrl()` solo deja pasar `https`.
- **¿Por qué cuentas el dinero en centavos?** Porque en JavaScript `0.1 + 0.2` da `0.30000000000000004`.
- **¿Por qué Preact solo en el panel?** El cliente que compra no necesita descargarlo.
