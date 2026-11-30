// Chave de texto simples (grupamento, objetivo): letras minúsculas e sublinhado
const CHAVE = /^[a-z_]{1,30}$/;

// "a,b,c" -> ["a","b","c"] (aceita também o parâmetro repetido)
const lista = (valor, max = 20) =>
  String(valor ?? "").split(",").map(s => s.trim()).filter(Boolean).slice(0, max);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Hash bcrypt (custo 12) de um texto aleatório que ninguém conhece. O login compara a senha
// com ele quando o e-mail não existe, para gastar o mesmo tempo e não revelar quais e-mails
// têm conta. Fica pronto no código: gerar com hashSync na carga travava a CPU em todo cold start.
const HASH_FALSO = "$2b$12$.f5lcM9WpDg3s.9X43WnP.kl9daN55u0n0vCb5.yyZwmw3BicKNgW";

// Mesmo formato já usado na tabela: (34) 99999-9999
function formatarTelefone(digitos) {
  return digitos.length === 11
    ? `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
    : `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
}

module.exports = { CHAVE, lista, EMAIL_RE, HASH_FALSO, formatarTelefone };
