const { Pool } = require("pg");

const producao = process.env.NODE_ENV === "production";
const naVercel = !!process.env.VERCEL;

// Endereço do banco: Supabase > Connect. Na Vercel, use o "Transaction pooler" (porta 6543).
function lerUrl() {
  const bruta = process.env.DATABASE_URL;
  if (!bruta) throw new Error("Defina DATABASE_URL no arquivo .env ou nas variáveis da Vercel.");
  let url;
  try {
    url = new URL(bruta.trim());
  } catch (_) {
    // O erro original do Node traz a URL inteira (com a senha) e iria parar no log
    throw new Error(
      "DATABASE_URL inválida. Use o endereço do Supabase (Connect > Transaction pooler), " +
      "começando com postgresql://. Senha com @ # / ? : % precisa ser trocada ou codificada.");
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    throw new Error("DATABASE_URL precisa começar com postgresql:// (é o endereço do Supabase).");
  }
  // O SSL é configurado abaixo; um sslmode na URL passaria por cima dessa configuração
  url.searchParams.delete("sslmode");
  return url;
}

function configSsl(url) {
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (process.env.DB_SSL === "false" || (local && process.env.DB_SSL !== "true")) return false;

  // Com o certificado do Supabase (Database Settings > SSL Configuration), o servidor é
  // conferido de verdade e ninguém no caminho consegue se passar pelo banco.
  const ca = process.env.DB_CA_CERT;
  if (ca) return { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true };

  if (producao) {
    console.warn("DB_CA_CERT não definido: a conexão com o banco é criptografada, mas o certificado não é conferido.");
  }
  return { rejectUnauthorized: false };
}

let pool = null;
function getPool() {
  if (!pool) {
    const url = lerUrl();
    pool = new Pool({
      connectionString: url.toString(),
      ssl: configSsl(url),
      // Cada instância da Vercel abre o seu pool; o pooler do Supabase segura o resto
      max: Number(process.env.DB_POOL_MAX) || (naVercel ? 3 : 10),
      idleTimeoutMillis: naVercel ? 10000 : 30000,
      connectionTimeoutMillis: 10000,
      // Limite do lado do Node: o pooler do Supabase não repassa statement_timeout da conexão
      query_timeout: 15000
    });
    // Conexão parada que cai não pode derrubar o processo
    pool.on("error", err => console.error("Conexão do pool caiu:", err.message));
  }
  return pool;
}

// Consulta simples: devolve as linhas
const query = async (texto, params) => (await getPool().query(texto, params)).rows;

// Consulta que precisa saber quantas linhas mudou (UPDATE/DELETE)
const executar = async (texto, params) => (await getPool().query(texto, params)).rowCount;

// Roda fn(cliente) dentro de BEGIN/COMMIT; qualquer erro desfaz tudo
async function transacao(fn) {
  const cliente = await getPool().connect();
  try {
    await cliente.query("BEGIN");
    const r = await fn(cliente);
    await cliente.query("COMMIT");
    return r;
  } catch (err) {
    try { await cliente.query("ROLLBACK"); } catch (_) {}
    throw err;
  } finally {
    cliente.release();
  }
}

// Código do Postgres para valor repetido em coluna única
const DUPLICADO = "23505";

module.exports = { query, executar, transacao, DUPLICADO };
