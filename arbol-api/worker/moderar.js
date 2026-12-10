// Página privada para borrar esferas: /api/arbol/admin
export const PAGINA_MODERAR = `<!doctype html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Moderar el árbol</title>
<style>
  body { font-family: Arial, sans-serif; max-width: 30rem; margin: 0 auto; padding: 1rem; color: #242129; }
  input, button { font: inherit; padding: .6rem .8rem; border-radius: 8px; border: 1px solid #8e2472; }
  button { background: #8e2472; color: #fff; cursor: pointer; }
  ul { list-style: none; padding: 0; }
  li { display: flex; justify-content: space-between; align-items: center; padding: .4rem 0; border-bottom: 1px solid #eee; }
</style></head><body>
<h1>Moderar el árbol</h1>
<form id="f"><input id="clave" type="password" placeholder="Clave" required autocomplete="current-password"> <button>Entrar</button></form>
<p id="estado" role="status"></p>
<ul id="lista"></ul>
<script>
  const $ = (id) => document.getElementById(id);
  const pedir = (ruta, method) => fetch(ruta, { method, cache: "no-store", headers: { Authorization: "Bearer " + encodeURIComponent($("clave").value) } });
  async function cargar() {
    const r = await pedir("/api/arbol/admin/esferas", "GET");
    $("lista").textContent = "";
    if (!r.ok) { $("estado").textContent = "Clave incorrecta."; return; }
    const { esferas } = await r.json();
    $("estado").textContent = esferas.length + " esferas (las más nuevas arriba)";
    for (const e of esferas) {
      const li = document.createElement("li"), b = document.createElement("button");
      const texto = document.createElement("span");
      texto.textContent = e.nombre + " · pino " + (e.pino + 1);
      b.textContent = "Borrar";
      b.onclick = async () => {
        if (!confirm("¿Borrar la esfera de " + e.nombre + "?")) return;
        await pedir("/api/arbol/admin/esferas/" + e.id, "DELETE");
        cargar();
      };
      li.append(texto, b);
      $("lista").appendChild(li);
    }
  }
  $("f").onsubmit = (ev) => { ev.preventDefault(); cargar(); };
</script>
</body></html>`;
