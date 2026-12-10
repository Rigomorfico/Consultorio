// Filtro de nombres. No atrapa todo: lo que se cuele se borra desde la página de moderación.

// Se rechazan aunque vengan pegadas a otras letras
const DENTRO = ["pendej", "chinga", "verga", "mierda", "mamada", "putit", "pinche", "culer", "cabron", "joto", "maricon", "zorra", "nazi", "fuck", "bitch"];
// Se rechazan solo como palabra completa (para no bloquear Penélope, Computo, etc.)
const PALABRAS = ["puta", "puto", "putos", "putas", "pene", "culo", "ano", "caca", "teta", "tetas", "pito", "mames", "pedo", "porno", "sexo", "perra", "idiota", "estupido", "estupida", "naco", "marica", "shit", "dick"];

// minúsculas, sin acentos y sin letras repetidas: "Püuutoo" -> "puto"
const limpiar = (t) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/(.)\1+/g, "$1");

export function nombrePermitido(nombre) {
  const partes = limpiar(nombre).split(/[^a-z]+/).filter(Boolean);
  const junto = partes.join("");
  const exactas = PALABRAS.map(limpiar);
  // "p u t o" o "p.u.t.o" se revisan como una sola palabra
  const sueltas = partes.every((p) => p.length === 1);
  const revisar = sueltas ? [limpiar(junto)] : partes;
  if (revisar.some((p) => exactas.includes(p))) return false;
  return !DENTRO.map(limpiar).some((m) => limpiar(junto).includes(m));
}
