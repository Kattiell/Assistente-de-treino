const crypto = require("crypto");

// Sem 0/O, 1/I/L: o professor digita o código lendo no celular
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TAMANHO = 12; // 31^12 ≈ 2^59 combinações

// Código no formato ABCD-EFGH-JKMN
function novoCodigo() {
  let c = "";
  for (let i = 0; i < TAMANHO; i++) c += ALFABETO[crypto.randomInt(ALFABETO.length)];
  return c.match(/.{4}/g).join("-");
}

// Aceita minúsculas, espaços e com ou sem traço: só letras e números contam
const normalizar = codigo => String(codigo ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// O banco guarda só o hash: quem ler a tabela não consegue usar o convite
const hashCodigo = codigo => crypto.createHash("sha256").update(normalizar(codigo)).digest("hex");

const codigoValido = codigo => normalizar(codigo).length === TAMANHO;

module.exports = { novoCodigo, normalizar, hashCodigo, codigoValido };
