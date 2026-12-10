// API del árbol navideño. Guarda solo apodo, color, lugar y fecha.
import { DurableObject } from "cloudflare:workers";
import { nombrePermitido } from "./filtro.js";
import { PAGINA_MODERAR } from "./moderar.js";

const POR_PINO = 30;    // igual que los lugares dibujados en Javascript/arbol.js
const COLORES = 6;
const MAX_PINOS = 100;
// Generoso a propósito: muchos celulares comparten la misma dirección IP
const POR_IP_AL_DIA = 8;

const json = (datos, status = 200) =>
  Response.json(datos, { status, headers: { "Cache-Control": "no-store" } });

export class Arbol extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.crearTablas();
  }

  crearTablas() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS esferas (
      id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, color INTEGER NOT NULL,
      pino INTEGER NOT NULL, lugar INTEGER NOT NULL, fecha TEXT NOT NULL, UNIQUE (pino, lugar))`);
    // Freno anti-spam: huella cifrada de la IP, solo del día en curso
    this.sql.exec("CREATE TABLE IF NOT EXISTS visitas (huella TEXT NOT NULL, dia TEXT NOT NULL)");
  }

  listar() {
    return this.sql.exec("SELECT id, nombre, color, pino, lugar FROM esferas ORDER BY id").toArray();
  }

  // Un Durable Object atiende de una en una, así dos personas no ganan el mismo lugar
  async colgar({ nombre, color, pino, lugar }, ip) {
    const dia = new Date().toISOString().slice(0, 10);
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(this.ctx.id.toString() + dia + ip));
    const huella = btoa(String.fromCharCode(...new Uint8Array(bytes)));

    this.sql.exec("DELETE FROM visitas WHERE dia <> ?", dia);
    const usadas = this.sql.exec("SELECT COUNT(*) AS n FROM visitas WHERE huella = ?", huella).one().n;
    if (usadas >= POR_IP_AL_DIA) return { error: "limite" };

    const { n, ultimo } = this.sql.exec("SELECT COUNT(*) AS n, COALESCE(MAX(pino), 0) AS ultimo FROM esferas").one();
    // Un pino nuevo solo se abre cuando todos los anteriores están llenos
    const maximo = n >= (ultimo + 1) * POR_PINO ? ultimo + 1 : ultimo;
    if (pino > maximo) return { error: "ocupado" };
    if (this.sql.exec("SELECT 1 FROM esferas WHERE pino = ? AND lugar = ?", pino, lugar).toArray().length) {
      return { error: "ocupado" };
    }

    const { id } = this.sql.exec(
      "INSERT INTO esferas (nombre, color, pino, lugar, fecha) VALUES (?, ?, ?, ?, ?) RETURNING id",
      nombre, color, pino, lugar, new Date().toISOString()).one();
    this.sql.exec("INSERT INTO visitas (huella, dia) VALUES (?, ?)", huella, dia);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.parse(this.env.BORRA));
    return { id };
  }

  borrar(id) {
    this.sql.exec("DELETE FROM esferas WHERE id = ?", id);
  }

  // Fin de temporada: se borra todo
  async alarm() {
    await this.ctx.storage.deleteAll();
    this.crearTablas();
  }
}

async function esAdmin(request, env) {
  if (!env.CLAVE_ADMIN || env.CLAVE_ADMIN.length < 8) return false;
  const dada = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
  const codificar = new TextEncoder();
  const [a, b] = await Promise.all([dada, encodeURIComponent(env.CLAVE_ADMIN)]
    .map((t) => crypto.subtle.digest("SHA-256", codificar.encode(t))));
  return crypto.subtle.timingSafeEqual(a, b);
}

async function esHumano(token, ip, env) {
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) return true;
  if (typeof token !== "string" || !token) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip })
  });
  return (await r.json()).success === true;
}

const entero = (v, max) => Number.isInteger(v) && v >= 0 && v < max;

export default {
  async fetch(request, env) {
    const ruta = new URL(request.url).pathname.replace(/\/+$/, "");
    const metodo = request.method;
    const arbol = env.ARBOL.get(env.ARBOL.idFromName(env.TEMPORADA));
    const abierto = Date.now() < Date.parse(env.CIERRA);

    if (ruta === "/api/arbol" && metodo === "GET") {
      const esferas = Date.now() < Date.parse(env.BORRA) ? await arbol.listar() : [];
      return json({ esferas, abierto, turnstile: env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : "" });
    }

    if (ruta === "/api/arbol" && metodo === "POST") {
      if (!abierto) return json({ error: "cerrado" }, 403);
      // Exigir JSON impide que otra página envíe esferas desde el navegador de un visitante
      if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) return json({ error: "formato" }, 415);
      const texto = await request.text();
      if (texto.length > 4096) return json({ error: "formato" }, 413);
      let datos;
      try { datos = JSON.parse(texto); } catch { return json({ error: "formato" }, 400); }

      const nombre = typeof datos?.nombre === "string" ? datos.nombre.normalize("NFC").trim().replace(/\s+/g, " ") : "";
      if (!/^[\p{L}\p{M} .'-]{2,15}$/u.test(nombre) || !/\p{L}/u.test(nombre) || !nombrePermitido(nombre)) {
        return json({ error: "nombre" }, 400);
      }
      if (!entero(datos.color, COLORES) || !entero(datos.pino, MAX_PINOS) || !entero(datos.lugar, POR_PINO)) {
        return json({ error: "formato" }, 400);
      }
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      if (!(await esHumano(datos.turnstile, ip, env))) return json({ error: "verificacion" }, 403);

      const resultado = await arbol.colgar({ nombre, color: datos.color, pino: datos.pino, lugar: datos.lugar }, ip);
      if (resultado.error) return json(resultado, resultado.error === "limite" ? 429 : 409);
      return json(resultado, 201);
    }

    if (ruta === "/api/arbol/admin" && metodo === "GET") {
      return new Response(PAGINA_MODERAR, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" }
      });
    }

    const borrar = ruta.match(/^\/api\/arbol\/admin\/esferas(?:\/(\d+))?$/);
    if (borrar) {
      if (!(await esAdmin(request, env))) return json({ error: "clave" }, 401);
      if (!borrar[1] && metodo === "GET") return json({ esferas: (await arbol.listar()).reverse() });
      if (borrar[1] && metodo === "DELETE") {
        await arbol.borrar(Number(borrar[1]));
        return json({ ok: true });
      }
    }

    return json({ error: "no encontrado" }, 404);
  }
};
