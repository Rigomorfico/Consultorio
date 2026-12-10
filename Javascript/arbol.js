/* El árbol de nuestra comunidad.
   Las esferas se guardan en el Worker de arbol-api/ (ruta /api/arbol). */
(function () {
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
  var POR_PINO = LUGARES.length;

  var API = "/api/arbol";
  var CLAVE = "nv-arbol-2026"; // la esfera de este navegador; cambiarla cada temporada
  var MENSAJES = {
    ocupado: "Ese lugar se acaba de ocupar, elige otro.",
    nombre: "Ese nombre no se puede usar. Cámbialo, por favor.",
    cerrado: "El árbol ya cerró por esta temporada.",
    limite: "Ya se colgaron muchas esferas desde esta conexión. Intenta mañana.",
    verificacion: "Espera a que termine la verificación y vuelve a intentarlo."
  };

  var almacen = {
    abierto: true,
    turnstile: "",
    mia: function () {
      try { return JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { return null; }
    },
    listar: function () {
      return fetch(API, { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("sin conexión");
        return r.json();
      }).then(function (datos) {
        almacen.abierto = datos.abierto;
        almacen.turnstile = datos.turnstile;
        var propia = almacen.mia(), sigue = false;
        datos.esferas.forEach(function (d) {
          if (propia && d.id === propia.id && d.nombre === propia.nombre) d.mia = sigue = true;
        });
        // Si se borró desde moderación, esta persona puede colgar otra
        if (propia && !sigue) try { localStorage.removeItem(CLAVE); } catch (e) {}
        return datos.esferas;
      });
    },
    colgar: function (esfera) {
      return fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(esfera) })
        .then(function (r) {
          return r.json().then(function (datos) {
            if (!r.ok) throw new Error(datos.error);
            try {
              localStorage.setItem(CLAVE, JSON.stringify({ id: datos.id, nombre: esfera.nombre }));
            } catch (e) {} // sin almacenamiento la esfera igual queda colgada
          });
        });
    }
  };

  var SVG = "http://www.w3.org/2000/svg";
  var $ = function (id) { return document.getElementById(id); };
  var lista = [];
  var pagina = 0;
  var pendiente = null;   // esfera preparada que aún no se cuelga: {nombre, color}
  var guardando = false;
  var arrastre = null;    // {id, copia}
  var cargado = false;
  var verificacion = { widget: null, token: "" }; // Turnstile (antirrobots)

  function prepararVerificacion() {
    if (!almacen.turnstile) return;
    function pintarWidget() {
      if (verificacion.widget !== null) return;
      verificacion.widget = window.turnstile.render("#verificacion", {
        sitekey: almacen.turnstile,
        callback: function (token) { verificacion.token = token; },
        "expired-callback": function () { verificacion.token = ""; }
      });
    }
    if (window.turnstile) return pintarWidget();
    if (document.getElementById("turnstile-js")) return;
    var s = document.createElement("script");
    s.id = "turnstile-js";
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = pintarWidget;
    document.head.appendChild(s);
  }

  function renovarVerificacion() {
    verificacion.token = "";
    if (verificacion.widget !== null) window.turnstile.reset(verificacion.widget);
  }

  function nodo(tipo, atributos, texto) {
    var n = document.createElementNS(SVG, tipo);
    for (var a in atributos) n.setAttribute(a, atributos[a]);
    if (texto !== undefined) n.textContent = texto; // nunca innerHTML: el nombre lo escribe el público
    return n;
  }

  function dibujarEsfera(dato, lugar, nueva) {
    var x = lugar[0], y = lugar[1];
    var g = nodo("g", {
      "class": "esfera" + (dato.mia ? " mia" : "") + (nueva ? " nueva" : ""),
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

    function elegir() {
      var antes = $("esferas").querySelector(".activa");
      if (antes) antes.classList.remove("activa");
      g.classList.remove("nueva");
      g.classList.add("activa");
      $("elegida").textContent = "🎄 Esfera de " + dato.nombre;
    }
    g.addEventListener("click", elegir);
    g.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); elegir(); }
    });
    return g;
  }

  // Un pino nuevo solo se abre cuando todos los anteriores están llenos
  function totalPinos() {
    var total = lista.reduce(function (m, d) { return Math.max(m, d.pino + 1); }, 1);
    if (pendiente && lista.length >= total * POR_PINO) total++;
    return total;
  }

  function libres() {
    var ocupados = {};
    lista.forEach(function (d) { if (d.pino === pagina) ocupados[d.lugar] = true; });
    return LUGARES.map(function (_, i) { return i; }).filter(function (i) { return !ocupados[i]; });
  }

  function dibujarHueco(lugar, numero) {
    var x = LUGARES[lugar][0], y = LUGARES[lugar][1];
    var g = nodo("g", { "class": "hueco", "data-lugar": lugar, tabindex: "0", role: "button", "aria-label": "Colgar en el lugar libre " + numero });
    g.appendChild(nodo("circle", { "class": "toque", cx: x, cy: y, r: 36 }));
    g.appendChild(nodo("circle", { "class": "marca", cx: x, cy: y, r: 21 }));
    g.appendChild(nodo("text", { x: x, y: y + 8 }, "+"));
    g.addEventListener("click", function () { colgarEn(lugar); });
    g.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); colgarEn(lugar); }
    });
    return g;
  }

  // Lugar libre más cercano al punto de la pantalla, o null si el punto está fuera del pino
  function lugarCercano(x, y) {
    var punto = $("pino").createSVGPoint();
    punto.x = x;
    punto.y = y;
    var p = punto.matrixTransform($("pino").getScreenCTM().inverse());
    if (p.x < 0 || p.x > 600 || p.y < 0 || p.y > 760) return null;
    var mejor = null, menor = Infinity;
    libres().forEach(function (i) {
      var d = Math.hypot(LUGARES[i][0] - p.x, LUGARES[i][1] - p.y);
      if (d < menor) { menor = d; mejor = i; }
    });
    return mejor;
  }

  function marcar(lugar) {
    $("huecos").querySelectorAll(".hueco").forEach(function (h) {
      h.classList.toggle("cerca", Number(h.getAttribute("data-lugar")) === lugar);
    });
  }

  function empezarColocar(esfera) {
    pendiente = esfera;
    var bola = $("mi-bola");
    bola.style.backgroundColor = COLORES[esfera.color][1];
    bola.textContent = Array.from(esfera.nombre)[0].toUpperCase();
    // Abre el primer pino que tenga espacio
    for (pagina = 0; pagina < totalPinos() - 1 && !libres().length; pagina++);
    mostrarPanel();
    pintar();
    prepararVerificacion();
    $("elegida").textContent = "Elige dónde colgar tu esfera.";
    $("bandeja").focus({ preventScroll: true });
    var menu = document.querySelector(".site-header");
    document.documentElement.style.setProperty("--encabezado", (menu ? menu.offsetHeight : 0) + "px");
    document.querySelector(".arbol-escena").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Se guarda de inmediato, sin paso de confirmación
  function colgarEn(lugar) {
    if (!pendiente || guardando) return;
    if (almacen.turnstile && !verificacion.token) { $("elegida").textContent = MENSAJES.verificacion; return; }
    guardando = true;
    $("elegida").textContent = "Colgando tu esfera…";
    var esfera = { nombre: pendiente.nombre, color: pendiente.color, pino: pagina, lugar: lugar, turnstile: verificacion.token };
    almacen.colgar(esfera).then(recargar).then(function () {
      pendiente = null;
      mostrarPanel();
      pintar(true);
      $("elegida").textContent = "✨ ¡Listo! Tu esfera quedó colgada.";
      $("gracias").focus({ preventScroll: true });
    }).catch(function (error) {
      var tipo = error && error.message;
      renovarVerificacion();
      return recargar().catch(function () {}).then(function () {
        if (tipo === "nombre" || tipo === "cerrado") {
          pendiente = null;
          mostrarPanel();
        }
        pintar();
        var mensaje = MENSAJES[tipo] || "No se pudo colgar tu esfera. Revisa tu conexión e intenta de nuevo.";
        $("elegida").textContent = mensaje;
        if (tipo === "nombre") { $("apodo-error").textContent = mensaje; $("apodo").focus(); }
      });
    }).then(function () { guardando = false; });
  }

  function soltarArrastre() {
    if (!arrastre) return;
    if (arrastre.copia) arrastre.copia.remove();
    arrastre = null;
    $("mi-bola").classList.remove("origen");
    marcar(null);
  }

  $("mi-bola").addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || arrastre) return;
    e.preventDefault();
    this.setPointerCapture(e.pointerId);
    var copia = this.cloneNode(true);
    copia.removeAttribute("id");
    copia.classList.add("fantasma");
    copia.style.left = e.clientX + "px";
    copia.style.top = e.clientY + "px";
    document.body.appendChild(copia);
    this.classList.add("origen");
    arrastre = { id: e.pointerId, copia: copia };
  });
  $("mi-bola").addEventListener("pointermove", function (e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    arrastre.copia.style.left = e.clientX + "px";
    arrastre.copia.style.top = e.clientY + "px";
    marcar(sobreBandeja(e) ? null : lugarCercano(e.clientX, e.clientY));
  });
  $("mi-bola").addEventListener("pointerup", function (e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    var lugar = sobreBandeja(e) ? null : lugarCercano(e.clientX, e.clientY);
    soltarArrastre();
    if (lugar !== null) colgarEn(lugar);
  });
  $("mi-bola").addEventListener("pointercancel", soltarArrastre);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") soltarArrastre(); });

  // La bandeja puede quedar encima del pino: soltar sobre ella no cuelga nada
  function sobreBandeja(e) {
    var r = $("bandeja").getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  $("cambiar").addEventListener("click", function () {
    soltarArrastre();
    pendiente = null;
    mostrarPanel();
    pintar();
    $("apodo").focus();
  });

  function pintar(animarMia) {
    var total = totalPinos();
    pagina = Math.min(Math.max(pagina, 0), total - 1);
    var capa = $("esferas");
    capa.textContent = "";
    lista.forEach(function (dato) {
      if (dato.pino === pagina) capa.appendChild(dibujarEsfera(dato, LUGARES[dato.lugar], animarMia && dato.mia));
    });
    $("huecos").textContent = "";
    if (pendiente) libres().forEach(function (lugar, i) { $("huecos").appendChild(dibujarHueco(lugar, i + 1)); });
    $("pino-numero").textContent = "Pino " + (pagina + 1) + " de " + total;
    $("pino-ant").disabled = pagina === 0;
    $("pino-sig").disabled = pagina === total - 1;
    $("pino-numero").parentNode.hidden = total === 1;
    $("total").textContent = lista.length === 0 ? "¡Sé la primera persona en colgar una esfera!"
      : lista.length === 1 ? "Ya hay 1 esfera colgada" : "Ya hay " + lista.length + " esferas colgadas";
  }

  function pinoDeMia() {
    for (var i = 0; i < lista.length; i++) if (lista[i].mia) return lista[i].pino;
    return 0;
  }

  function mostrarPanel() {
    var propia = almacen.mia();
    $("form-esfera").hidden = !cargado || !!propia || !!pendiente || !almacen.abierto;
    $("cerrado").hidden = !cargado || !!propia || almacen.abierto;
    $("bandeja").hidden = !pendiente;
    document.querySelector(".arbol-escena").classList.toggle("colocando", !!pendiente);
    $("gracias").hidden = !propia;
    if (propia) $("gracias-texto").textContent = propia.nombre + ", tu esfera ya forma parte del árbol. ¡Felices fiestas!";
  }

  function verMia(animar) {
    pagina = pinoDeMia();
    pintar(animar);
    $("pino").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function recargar() {
    return almacen.listar().then(function (datos) { lista = datos; });
  }

  COLORES.forEach(function (c, i) {
    var etiqueta = document.createElement("label");
    var radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "color";
    radio.value = i;
    radio.checked = i === 0;
    radio.setAttribute("aria-label", c[0]);
    var muestra = document.createElement("span");
    muestra.style.backgroundColor = c[1];
    muestra.title = c[0];
    etiqueta.append(radio, muestra);
    $("colores").appendChild(etiqueta);
  });

  $("form-esfera").addEventListener("submit", function (e) {
    e.preventDefault();
    var nombre = $("apodo").value.trim().replace(/\s+/g, " ");
    // Solo letras, espacios, punto, apóstrofo y guion: así no entran enlaces ni teléfonos
    var valido = /^[\p{L}\p{M} .'-]{2,15}$/u.test(nombre) && /\p{L}/u.test(nombre);
    $("apodo-error").textContent = valido ? "" : "Escribe de 2 a 15 letras, sin números.";
    if (!valido) { $("apodo").focus(); return; }
    var color = Number(this.querySelector('input[name="color"]:checked').value);
    empezarColocar({ nombre: nombre, color: color });
  });

  $("ver-mia").addEventListener("click", function () { verMia(true); });
  $("pino-ant").addEventListener("click", function () { pagina--; pintar(); });
  $("pino-sig").addEventListener("click", function () { pagina++; pintar(); });

  // En Android, dejar el dedo presionado dispara "contextmenu" y seguridad.js mandaría a la
  // página de error. En el pino y la bandeja se anula antes de que llegue allá.
  document.querySelector(".arbol-escena").addEventListener("contextmenu", function (e) {
    e.preventDefault();
    e.stopPropagation();
  });

  function iniciar() {
    recargar().then(function () {
      cargado = true;
      mostrarPanel();
      pintar();
      // Trae las esferas nuevas de otras personas sin recargar la página
      setInterval(function () {
        if (document.hidden || arrastre || guardando) return;
        var antes = JSON.stringify(lista);
        recargar().then(function () {
          if (arrastre || guardando || JSON.stringify(lista) === antes) return;
          mostrarPanel();
          pintar();
        }).catch(function () {});
      }, 20000);
    }).catch(function () {
      $("elegida").textContent = "No pudimos cargar el árbol. Vuelve a intentarlo en un momento.";
      setTimeout(iniciar, 8000);
    });
  }

  mostrarPanel();
  iniciar();
})();
