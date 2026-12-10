// Prueba local: node probar.js
// Copia solo lo que usa el árbol (el .git del sitio es demasiado grande para el servidor de prueba).
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const raiz = path.join(__dirname, "..");
const copia = path.join(__dirname, ".wrangler", "sitio");

fs.rmSync(copia, { recursive: true, force: true });
for (const nombre of ["arbol.html", "index.html", "404.html", "Estilos", "Javascript", "Imagenes"]) {
  fs.cpSync(path.join(raiz, nombre), path.join(copia, nombre), { recursive: true });
}
spawn("npx wrangler dev --assets .wrangler/sitio", { cwd: __dirname, stdio: "inherit", shell: true });
