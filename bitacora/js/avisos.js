// Recordatorios de citas por Web Push.
// Al servidor solo viajan la fecha y la hora de cada aviso; nunca el nombre ni el tipo de consulta.
(() => {
    "use strict";

    const database = window.LocalDatabase;
    const API = "api/avisos";
    const $ = (selector) => document.querySelector(selector);
    const elements = {
        status: $("#avisos-status"),
        lead: $("#avisos-lead"),
        enable: $("#avisos-enable"),
        test: $("#avisos-test"),
        disable: $("#avisos-disable")
    };
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const HORIZON = 180 * 86400000; // avisos de los próximos 6 meses

    let settings = { enabled: false, lead: 30, deviceId: "" };
    let getAppointments = () => [];
    let ready = false;
    let timer = 0;
    let syncing = false;
    let pendingSync = false;

    function setStatus(text, kind) {
        elements.status.textContent = text;
        elements.status.classList.toggle("is-on", kind === "on");
        elements.status.classList.toggle("is-warn", kind === "warn");
    }

    function renderButtons() {
        elements.enable.hidden = settings.enabled;
        elements.test.hidden = !settings.enabled;
        elements.disable.hidden = !settings.enabled;
        elements.lead.value = String(settings.lead);
    }

    function createId() {
        if (crypto.randomUUID) return crypto.randomUUID();
        return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }

    function base64UrlToBytes(value) {
        const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
        const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
        return Uint8Array.from(binary, (character) => character.charCodeAt(0));
    }

    async function saveSettings() {
        await database.saveSetting({ key: "avisos", value: settings });
    }

    async function api(method, path, body) {
        const response = await fetch(`${API}${path}`, {
            method,
            cache: "no-store",
            headers: body ? { "Content-Type": "application/json" } : {},
            body: body ? JSON.stringify(body) : undefined
        });
        let data = {};
        try { data = await response.json(); } catch { data = {}; }
        if (!response.ok) throw new Error(data.error || `error ${response.status}`);
        return data;
    }

    async function getSubscription(create) {
        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription && create) {
            const { publicKey } = await api("GET", "/clave");
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: base64UrlToBytes(publicKey)
            });
        }
        return subscription;
    }

    // Hora del aviso = inicio de la cita menos la anticipación elegida (en hora local del celular).
    function computeReminders() {
        const now = Date.now();
        return getAppointments()
            .map((appointment) => {
                const [year, month, day] = appointment.date.split("-").map(Number);
                const start = new Date(year, month - 1, day, appointment.hour).getTime();
                return { at: start - settings.lead * 60000, date: appointment.date, hour: appointment.hour };
            })
            .filter((reminder) => reminder.at > now && reminder.at < now + HORIZON)
            .sort((left, right) => left.at - right.at)
            .slice(0, 500);
    }

    function describeActive(result) {
        const count = result.scheduled || 0;
        if (!count) return "Avisos activos en este celular. No hay citas próximas por avisar.";
        const next = new Date(result.next);
        const when = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(next);
        return `Avisos activos · ${count} ${count === 1 ? "cita programada" : "citas programadas"}. Próximo aviso: ${when}.`;
    }

    async function sync() {
        if (!ready || !settings.enabled) return;
        if (syncing) { pendingSync = true; return; }
        syncing = true;
        try {
            if (Notification.permission !== "granted") {
                setStatus("Los avisos están bloqueados para esta app. Permítelos en los ajustes del teléfono y vuelve a activarlos.", "warn");
                return;
            }
            const subscription = await getSubscription(true);
            const result = await api("PUT", "", {
                deviceId: settings.deviceId,
                subscription: subscription.toJSON(),
                lead: settings.lead,
                reminders: computeReminders()
            });
            setStatus(describeActive(result), "on");
        } catch (error) {
            setStatus(navigator.onLine
                ? `No se pudieron actualizar los avisos: ${error.message}.`
                : "Sin conexión: los avisos se actualizarán cuando vuelvas a tener internet.", "warn");
        } finally {
            syncing = false;
            if (pendingSync) { pendingSync = false; scheduleSync(); }
        }
    }

    function scheduleSync() {
        window.clearTimeout(timer);
        timer = window.setTimeout(sync, 1200);
    }

    async function enable() {
        if (!supported) return;
        // El permiso debe pedirse directamente en el toque (requisito de Safari).
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
            setStatus("No se concedió el permiso de notificaciones. Puedes cambiarlo en los ajustes del teléfono.", "warn");
            return;
        }
        settings = { ...settings, enabled: true, deviceId: settings.deviceId || createId() };
        renderButtons();
        setStatus("Activando avisos…");
        try {
            await saveSettings();
        } catch (error) {
            setStatus(`No se pudo guardar la preferencia: ${error.message}`, "warn");
        }
        await sync();
    }

    async function disable() {
        try { await api("DELETE", "", { deviceId: settings.deviceId }); } catch { /* el servidor limpia solo al fallar el envío */ }
        try {
            const subscription = await getSubscription(false);
            if (subscription) await subscription.unsubscribe();
        } catch { /* sin suscripción */ }
        settings = { ...settings, enabled: false };
        renderButtons();
        await saveSettings().catch(() => {});
        setStatus("Avisos desactivados en este celular.");
    }

    async function sendTest() {
        elements.test.disabled = true;
        try {
            await sync();
            const result = await api("POST", "/prueba", { deviceId: settings.deviceId });
            setStatus(result.ok
                ? "Prueba enviada. Debe llegar en unos segundos (con la app cerrada también)."
                : `El servicio de avisos rechazó la prueba${result.status ? ` (código ${result.status})` : ""}. Desactiva y vuelve a activar los avisos.`, result.ok ? "on" : "warn");
        } catch (error) {
            setStatus(`No se pudo enviar la prueba: ${error.message}.`, "warn");
        } finally {
            elements.test.disabled = false;
        }
    }

    async function init(appointmentsGetter) {
        getAppointments = appointmentsGetter;
        try {
            const saved = await database.readSetting("avisos");
            if (saved && saved.value) settings = { ...settings, ...saved.value };
        } catch { /* usa valores por defecto */ }
        if (![10, 15, 30, 60, 120, 1440].includes(settings.lead)) settings.lead = 30;
        renderButtons();

        if (!supported) {
            elements.enable.hidden = true;
            elements.lead.disabled = true;
            setStatus(isIOS && !isStandalone
                ? "En iPhone los avisos solo funcionan con la app instalada: Compartir → Agregar a pantalla de inicio, y ábrela desde su ícono."
                : "Este navegador no permite recibir avisos.", "warn");
            return;
        }
        elements.enable.addEventListener("click", enable);
        elements.disable.addEventListener("click", disable);
        elements.test.addEventListener("click", sendTest);
        elements.lead.addEventListener("change", async () => {
            settings = { ...settings, lead: Number(elements.lead.value) };
            await saveSettings().catch(() => {});
            scheduleSync();
        });
        window.addEventListener("online", scheduleSync);
        ready = true;
        if (settings.enabled) {
            setStatus("Actualizando avisos…");
            scheduleSync();
        }
    }

    window.Avisos = { init, changed: scheduleSync };
})();
