const rateLimit = require("express-rate-limit");
const { query, executar } = require("./db");

// Contador de tentativas guardado no Postgres (tabela senky.limites_acesso, criada em
// sql/supabase.sql). Em memória, cada instância da Vercel teria o seu contador e o
// limite valeria por instância, não por pessoa.
class LimitePgStore {
  constructor(prefixo) {
    this.prefix = prefixo + ":";
    this.localKeys = false;
  }

  init(opcoes) {
    this.windowMs = opcoes.windowMs;
  }

  // Uma instrução só: soma 1, ou recomeça do 1 se a janela já venceu
  async increment(chave) {
    const [linha] = await query(
      `INSERT INTO senky.limites_acesso AS l (chave, hits, reseta)
       VALUES ($1, 1, now() + $2 * interval '1 millisecond')
       ON CONFLICT (chave) DO UPDATE SET
         hits   = CASE WHEN l.reseta <= now() THEN 1 ELSE l.hits + 1 END,
         reseta = CASE WHEN l.reseta <= now() THEN EXCLUDED.reseta ELSE l.reseta END
       RETURNING hits, reseta`,
      [this.prefix + chave, this.windowMs]);
    return { totalHits: linha.hits, resetTime: linha.reseta };
  }

  async decrement(chave) {
    await executar("UPDATE senky.limites_acesso SET hits = hits - 1 WHERE chave = $1 AND hits > 0",
      [this.prefix + chave]);
  }

  async resetKey(chave) {
    await executar("DELETE FROM senky.limites_acesso WHERE chave = $1", [this.prefix + chave]);
  }
}

// Limitador com contador compartilhado entre instâncias. O prefixo separa os contadores.
const limite = (prefixo, { windowMs = 15 * 60 * 1000, limit, mensagem }) => rateLimit({
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  store: new LimitePgStore(prefixo),
  message: { erro: mensagem || "Muitas tentativas. Aguarde alguns minutos." }
});

module.exports = { limite };
