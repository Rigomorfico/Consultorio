// Worker "bitacora": sirve la app (assets) y la API de recordatorios en /api/avisos.
// Privacidad: el servidor solo recibe fecha y hora de cada aviso. El nombre del paciente
// nunca sale del celular; el Service Worker lo busca en IndexedDB al mostrar el aviso.
import { sendPush, b64urlDecode } from "./webpush.js";

const MAX_BODY = 64 * 1024;
const MAX_REMINDERS = 500;
const LATE_LIMIT = 20 * 60 * 1000; // un aviso con más de 20 min de retraso ya no se envía
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/i;
const SECURITY_HEADERS = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff"
};

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
    });
}

function configured(env) {
    return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}

function validDeviceId(value) {
    return typeof value === "string" && /^[A-Za-z0-9-]{16,64}$/.test(value);
}

function validSubscription(subscription) {
    try {
        if (!subscription || typeof subscription.endpoint !== "string" || !subscription.keys) return false;
        const url = new URL(subscription.endpoint);
        if (url.protocol !== "https:" || !PUSH_HOSTS.test(url.hostname)) return false;
        const p256dh = b64urlDecode(subscription.keys.p256dh);
        const auth = b64urlDecode(subscription.keys.auth);
        return p256dh.length === 65 && p256dh[0] === 4 && auth.length === 16;
    } catch {
        return false;
    }
}

function cleanReminders(list, now) {
    if (!Array.isArray(list) || list.length > MAX_REMINDERS) return null;
    const result = [];
    for (const item of list) {
        if (!item || !Number.isSafeInteger(item.at) || typeof item.date !== "string"
            || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !Number.isInteger(item.hour)
            || item.hour < 0 || item.hour > 23) return null;
        if (item.at < now - LATE_LIMIT || item.at > now + 400 * 86400000) continue;
        result.push({ at: item.at, date: item.date, hour: item.hour });
    }
    return result.sort((left, right) => left.at - right.at);
}

async function readJson(request) {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY) throw new Error("too-large");
    const text = await request.text();
    if (text.length > MAX_BODY) throw new Error("too-large");
    return JSON.parse(text);
}

function deviceStub(env, deviceId) {
    return env.AVISOS.get(env.AVISOS.idFromName(deviceId));
}

function callDevice(env, deviceId, action, payload) {
    return deviceStub(env, deviceId).fetch(`https://avisos.internal/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload || {})
    });
}

async function handleApi(request, env, url) {
    if (!configured(env)) return json({ error: "Los avisos aún no están configurados en el servidor." }, 503);

    if (request.method === "GET" && url.pathname === "/api/avisos/clave") {
        return json({ publicKey: env.VAPID_PUBLIC_KEY });
    }

    const route = `${request.method} ${url.pathname}`;
    if (!["PUT /api/avisos", "DELETE /api/avisos", "POST /api/avisos/prueba"].includes(route)) {
        return json({ error: "No encontrado." }, 404);
    }

    // Solo la propia app puede modificar avisos.
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "Origen no permitido." }, 403);

    let body;
    try {
        body = await readJson(request);
    } catch {
        return json({ error: "Solicitud inválida." }, 400);
    }
    if (!body || !validDeviceId(body.deviceId)) return json({ error: "Dispositivo inválido." }, 400);

    if (request.method === "PUT" && url.pathname === "/api/avisos") {
        const reminders = cleanReminders(body.reminders, Date.now());
        if (!validSubscription(body.subscription) || !reminders || !Number.isInteger(body.lead) || body.lead < 0 || body.lead > 1440) {
            return json({ error: "Datos de avisos inválidos." }, 400);
        }
        const subscription = { endpoint: body.subscription.endpoint, keys: { p256dh: body.subscription.keys.p256dh, auth: body.subscription.keys.auth } };
        return callDevice(env, body.deviceId, "guardar", { subscription, reminders, lead: body.lead });
    }
    if (request.method === "POST" && url.pathname === "/api/avisos/prueba") {
        return callDevice(env, body.deviceId, "probar");
    }
    if (request.method === "DELETE" && url.pathname === "/api/avisos") {
        return callDevice(env, body.deviceId, "borrar");
    }
    return json({ error: "No encontrado." }, 404);
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
        try {
            return await handleApi(request, env, url);
        } catch (error) {
            console.error("api", error && error.stack);
            return json({ error: "Error interno del servidor de avisos." }, 500);
        }
    }
};

// Un "casillero" por celular: guarda su suscripción push y las horas de sus avisos,
// y usa una alarma para despertar exactamente cuando toca el siguiente.
export class Avisos {
    constructor(state, env) {
        this.state = state;
        this.storage = state.storage;
        this.env = env;
    }

    async fetch(request) {
        const action = new URL(request.url).pathname.slice(1);
        const body = await request.json();
        if (action === "guardar") return json(await this.guardar(body));
        if (action === "probar") return json(await this.probar());
        if (action === "borrar") return json(await this.borrar());
        return json({ error: "Acción desconocida." }, 404);
    }

    async guardar({ subscription, reminders, lead }) {
        await this.storage.put({ subscription, reminders, lead, updatedAt: Date.now() });
        await this.programar(reminders);
        return { ok: true, scheduled: reminders.length, next: reminders.length ? reminders[0].at : null };
    }

    async probar() {
        const subscription = await this.storage.get("subscription");
        if (!subscription) return { ok: false, error: "Este dispositivo no tiene avisos activos." };
        const status = await sendPush(subscription, { kind: "prueba" }, this.env);
        if (status === 404 || status === 410) await this.borrar();
        return { ok: status >= 200 && status < 300, status };
    }

    async borrar() {
        await this.storage.deleteAlarm();
        await this.storage.deleteAll();
        return { ok: true };
    }

    async programar(reminders) {
        if (reminders.length) await this.storage.setAlarm(Math.max(reminders[0].at, Date.now() + 1000));
        else await this.storage.deleteAlarm();
    }

    async alarm() {
        const subscription = await this.storage.get("subscription");
        const reminders = (await this.storage.get("reminders")) || [];
        const lead = (await this.storage.get("lead")) || 0;
        if (!subscription) return;
        const now = Date.now();
        const pending = [];
        for (const reminder of reminders) {
            if (reminder.at > now + 15000) { pending.push(reminder); continue; }
            if (reminder.at < now - LATE_LIMIT) continue;
            let status = 0;
            try {
                status = await sendPush(subscription, { kind: "cita", date: reminder.date, hour: reminder.hour, lead }, this.env);
            } catch (error) {
                console.error("push", error && error.message);
            }
            if (status === 404 || status === 410) { await this.borrar(); return; } // el celular ya no existe o retiró el permiso
            const retry = status === 0 || status === 429 || status >= 500;
            if (retry && (reminder.tries || 0) < 3) pending.push({ ...reminder, at: now + 60000, tries: (reminder.tries || 0) + 1 });
        }
        pending.sort((left, right) => left.at - right.at);
        await this.storage.put("reminders", pending);
        await this.programar(pending);
    }
}
