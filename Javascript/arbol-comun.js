/* Piezas que comparten arbol.html y el árbol de la portada: colores, lugares y dibujo de esferas. */
var ArbolComun = (function () {
  "use strict";

  var COLORES = [
    ["Rojo", "#d62f2f"], ["Morado", "#7b2cbf"], ["Ciruela", "#8e2472"],
    ["Dorado", "#e8a400"], ["Verde", "#2f8f55"], ["Azul", "#2f7fc4"]
  ];
  // Filas del pino, de arriba hacia abajo: [altura, cuántas esferas, separación]
  var FILAS = [[148, 2, 78], [238, 3, 80], [318, 4, 74], [398, 4, 90], [474, 5, 82], [550, 6, 78], [624, 6, 86]];
  var LUGARES = [];
  FILAS.forEach(function (f) {
    for (var i = 0; i < f[1]; i++) {
      var x = 300 + (i - (f[1] - 1) / 2) * f[2];
      LUGARES.push([x, f[0] + (i % 2 ? 10 : -4)]);
    }
  });

  var SVG = "http://www.w3.org/2000/svg";

  function nodo(tipo, atributos, texto) {
    var n = document.createElementNS(SVG, tipo);
    for (var a in atributos) n.setAttribute(a, atributos[a]);
    if (texto !== undefined) n.textContent = texto; // nunca innerHTML: el nombre lo escribe el público
    return n;
  }

  function esfera(dato, lugar) {
    var x = lugar[0], y = lugar[1];
    var g = nodo("g", {
      "class": "esfera" + (dato.mia ? " mia" : ""),
      tabindex: "0", role: "button", "aria-label": "Esfera de " + dato.nombre
    });
    g.appendChild(nodo("path", { d: "M" + x + " " + (y - 40) + "v12", stroke: "#fff", "stroke-width": 2 }));
    g.appendChild(nodo("rect", { x: x - 7, y: y - 31, width: 14, height: 9, rx: 2, fill: "#ffd34d" }));
    g.appendChild(nodo("circle", { "class": "bola", cx: x, cy: y, r: 25, fill: COLORES[dato.color][1] }));
    g.appendChild(nodo("circle", { cx: x, cy: y, r: 25, fill: "url(#g-brillo)" }));
    g.appendChild(nodo("text", { x: x, y: y + 7, style: "fill:#fff;font-size:20px" }, Array.from(dato.nombre)[0].toUpperCase()));
    var ancho = Math.min(76, Math.max(40, dato.nombre.length * 8 + 12));
    g.appendChild(nodo("rect", { "class": "etiqueta", x: x - ancho / 2, y: y + 20, width: ancho, height: 18, rx: 9 }));
    var texto = nodo("text", { x: x, y: y + 33 }, dato.nombre);
    // Los nombres largos se comprimen para no salirse de su etiqueta
    if (dato.nombre.length > 8) {
      texto.setAttribute("textLength", ancho - 8);
      texto.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    g.appendChild(texto);

    return g;
  }

  return { COLORES: COLORES, LUGARES: LUGARES, nodo: nodo, esfera: esfera };
})();
