// Chave de texto simples (grupamento, objetivo): letras minúsculas e sublinhado
const CHAVE = /^[a-z_]{1,30}$/;

// "a,b,c" -> ["a","b","c"] (aceita também o parâmetro repetido)
const lista = (valor, max = 20) =>
  String(valor ?? "").split(",").map(s => s.trim()).filter(Boolean).slice(0, max);

// Monta "@g0, @g1, ..." registrando cada valor como parâmetro (nunca concatena valores no SQL)
function inParams(request, prefixo, valores, tipo) {
  return valores.map((v, i) => {
    request.input(prefixo + i, tipo, v);
    return "@" + prefixo + i;
  }).join(", ");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Mesmo formato já usado na tabela: (34) 99999-9999
function formatarTelefone(digitos) {
  return digitos.length === 11
    ? `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
    : `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
}

module.exports = { CHAVE, lista, inParams, EMAIL_RE, formatarTelefone };
