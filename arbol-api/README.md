# Árbol navideño (servidor)

Worker `arbol`: guarda las esferas de [arbol.html](../arbol.html) en un Durable Object.
Atiende solo `psicologamileidygarcia.com/api/arbol*`; el sitio principal no cambia.

Guarda apodo, color, lugar y fecha. Para frenar spam guarda además una huella cifrada de la IP,
que se descarta al cambiar el día. Todo se borra en la fecha `BORRA` de `wrangler.jsonc`.

## Probar en la computadora

```
cd arbol-api
node probar.js
```

La primera vez pregunta si instala `wrangler`: responder `y`. Si cambias un archivo del sitio, detén
con Ctrl+C y vuelve a ejecutarlo.

- Árbol: http://localhost:8787/arbol
- Moderación: http://localhost:8787/api/arbol/admin (clave local en `.dev.vars`, no se sube)

Abrir `arbol.html` con doble clic ya no funciona: necesita el servidor.

## Publicar (una vez)

1. `npx wrangler login` (abre Cloudflare en el navegador).
2. `npx wrangler deploy`
3. `npx wrangler secret put CLAVE_ADMIN` (clave nueva, mínimo 8 caracteres).
4. Opcional, antirrobots: crear un widget en Cloudflare → Turnstile para el dominio, poner la
   llave pública en `TURNSTILE_SITE_KEY`, volver a desplegar y ejecutar
   `npx wrangler secret put TURNSTILE_SECRET`.

Moderación publicada: https://psicologamileidygarcia.com/api/arbol/admin

## Otra Navidad

Cambiar `TEMPORADA`, `CIERRA` y `BORRA` en `wrangler.jsonc`, y la constante `CLAVE` en
`Javascript/arbol.js`.
