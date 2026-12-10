// Web Push sin dependencias (solo WebCrypto): cifrado aes128gcm (RFC 8291) y firma VAPID (RFC 8292).
const encoder = new TextEncoder();

export function b64urlEncode(bytes) {
    let binary = "";
    new Uint8Array(bytes).forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(value) {
    const base64 = String(value).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function concat(...parts) {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    parts.forEach((part) => { out.set(part, offset); offset += part.length; });
    return out;
}

async function hkdf(salt, ikm, info, length) {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
    return new Uint8Array(bits);
}

// Cifra el contenido para una suscripción (p256dh + auth del navegador).
export async function encryptPayload(payload, p256dh, auth) {
    const receiverPublic = b64urlDecode(p256dh);
    const authSecret = b64urlDecode(auth);
    const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const localPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
    const receiverKey = await crypto.subtle.importKey("raw", receiverPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: receiverKey }, local.privateKey, 256));

    const keyInfo = concat(encoder.encode("WebPush: info\0"), receiverPublic, localPublic);
    const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const contentKey = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);

    const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
    const plaintext = concat(encoder.encode(payload), new Uint8Array([2])); // 0x02 = último registro
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext));

    const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
    return concat(salt, recordSize, new Uint8Array([localPublic.length]), localPublic, ciphertext);
}

// Encabezado Authorization con un JWT ES256 firmado con la llave privada VAPID.
export async function vapidAuthorization(endpoint, publicKey, privateKey, subject) {
    const publicBytes = b64urlDecode(publicKey);
    const jwk = {
        kty: "EC", crv: "P-256",
        x: b64urlEncode(publicBytes.slice(1, 33)),
        y: b64urlEncode(publicBytes.slice(33, 65)),
        d: privateKey
    };
    const signingKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const header = b64urlEncode(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const claims = b64urlEncode(encoder.encode(JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: subject
    })));
    const unsigned = `${header}.${claims}`;
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, encoder.encode(unsigned));
    return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${publicKey}`;
}

// Envía un aviso. Devuelve el código HTTP del servicio push (201 = entregado; 404/410 = suscripción vencida).
export async function sendPush(subscription, data, env, fetchImpl = fetch) {
    const body = await encryptPayload(JSON.stringify(data), subscription.keys.p256dh, subscription.keys.auth);
    const response = await fetchImpl(subscription.endpoint, {
        method: "POST",
        headers: {
            Authorization: await vapidAuthorization(subscription.endpoint, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: "3600",
            Urgency: "high"
        },
        body
    });
    return response.status;
}
