/* El árbol de la comunidad en la portada: solo se mira. Las esferas se cuelgan en arbol.html. */
(function () {
  "use strict";

  var seccion = document.getElementById("arbol-portada");
  if (!seccion) return;
  // Mismas fechas que el anuncio navideño (en new Date los meses van de 0 a 11): hasta el 6 de enero
  var hoy = new Date();
  if (hoy < new Date(2026, 11, 1) || hoy >= new Date(2027, 0, 7)) return;

  var PINO = `<svg class="vista-pino" viewBox="0 0 600 760" role="img" aria-label="Pino rosa de la comunidad con sus esferas">
<defs>
<linearGradient id="g-pino" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#ff9fd0"/><stop offset="1" stop-color="#ee5fa9"/>
</linearGradient>
<radialGradient id="g-brillo" cx=".34" cy=".28" r=".75">
<stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".35" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".18"/>
</radialGradient>
</defs>
<rect x="270" y="655" width="60" height="75" rx="8" fill="#7a4a3a"/>
<ellipse cx="300" cy="730" rx="190" ry="20" fill="#c9a2e0" opacity=".55"/>
<path fill="url(#g-pino)" stroke="#d94d95" stroke-width="3" stroke-linejoin="round"
d="M300 62 Q332 128 392 184 Q362 190 345 182 Q378 250 444 304 Q410 312 388 302 Q428 380 504 438 Q466 448 440 436 Q486 522 566 590 Q520 604 494 590 Q520 636 582 668 Q500 704 430 676 Q370 712 300 682 Q230 712 170 676 Q100 704 18 668 Q80 636 106 590 Q80 604 34 590 Q114 522 160 436 Q134 448 96 438 Q172 380 212 302 Q190 312 156 304 Q222 250 255 182 Q238 190 208 184 Q268 128 300 62Z"/>
<path class="arbol-guirnalda" d="M244 190 Q310 236 372 196 M182 318 Q305 392 424 326 M128 450 Q300 548 478 458 M80 590 Q300 700 524 596"/>
<path class="arbol-estrella" d="M300 12 L314 46 L350 49 L322 72 L331 107 L300 88 L269 107 L278 72 L250 49 L286 46Z"/>
<g class="vista-esferas"></g>
<g class="arbol-regalos" aria-hidden="true">
<g transform="translate(60 706) scale(.7)"><rect width="76" height="54" rx="5" fill="#a83f8f"/><rect x="32" width="12" height="54" fill="#ffd1ec"/><path d="M38 0 Q18 -24 12 -8 Q16 2 38 0 Q58 -24 64 -8 Q60 2 38 0" fill="#ffd1ec"/></g>
<g transform="translate(130 718) scale(.7)"><rect width="62" height="40" rx="5" fill="#d62f2f"/><rect x="26" width="10" height="40" fill="#ffd34d"/></g>
<g transform="translate(468 710) scale(.7)"><rect width="88" height="50" rx="5" fill="#7b2cbf"/><rect x="38" width="12" height="50" fill="#e4bdfb"/><path d="M44 0 Q24 -22 18 -8 Q22 2 44 0 Q64 -22 70 -8 Q66 2 44 0" fill="#e4bdfb"/></g>
</g>
</svg>`;

  var lienzo = seccion.querySelector(".vista-lienzo");
  lienzo.innerHTML = PINO; // texto fijo; los nombres del público se escriben con textContent
  var capa = lienzo.querySelector(".vista-esferas");
  var nombreElegido = seccion.querySelector(".vista-nombre");
  var paginas = seccion.querySelector(".arbol-paginas");
  var botones = paginas.querySelectorAll("button");
  var lista = [], pagina = 0, firma = "";

  function pintar() {
    var total = lista.reduce(function (m, d) { return Math.max(m, d.pino + 1); }, 1);
    pagina = Math.min(Math.max(pagina, 0), total - 1);
    capa.textContent = "";
    lista.forEach(function (dato, i) {
      if (dato.pino !== pagina) return;
      var g = ArbolComun.esfera(dato, ArbolComun.LUGARES[dato.lugar]);
      g.style.animationDelay = -(i % 7) * 0.45 + "s"; // cada una se mece a su ritmo
      function elegir() { nombreElegido.textContent = "🎄 Esfera de " + dato.nombre; }
      g.addEventListener("click", elegir);
      g.addEventListener("focus", elegir);
      capa.appendChild(g);
    });
    paginas.hidden = total === 1;
    paginas.querySelector("span").textContent = "Pino " + (pagina + 1) + " de " + total;
    botones[0].disabled = pagina === 0;
    botones[1].disabled = pagina === total - 1;
    seccion.querySelector(".vista-total").textContent = lista.length === 0 ? "Aún no hay esferas colgadas."
      : lista.length === 1 ? "Ya hay 1 esfera colgada." : "Ya hay " + lista.length + " esferas colgadas.";
  }

  function cargar() {
    return fetch("/api/arbol", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("sin conexión");
      return r.json();
    }).then(function (datos) {
      var nueva = JSON.stringify(datos.esferas);
      if (nueva !== firma) {
        firma = nueva;
        lista = datos.esferas;
        pintar();
      }
      seccion.hidden = false; // si el servidor no responde, la portada queda como siempre
    });
  }

  botones[0].addEventListener("click", function () { pagina--; pintar(); });
  botones[1].addEventListener("click", function () { pagina++; pintar(); });
  // Dejar el dedo presionado en Android no debe llevar a la página de error (seguridad.js)
  seccion.addEventListener("contextmenu", function (e) { e.preventDefault(); e.stopPropagation(); });

  cargar().catch(function () {});
  setInterval(function () { if (!document.hidden) cargar().catch(function () {}); }, 30000);
})();
