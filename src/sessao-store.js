const session = require("express-session");
const { query, executar } = require("./db");

// Sessões guardadas no Postgres (tabela senky.sessoes, criada em sql/supabase.sql).
// Na memória do processo elas se perdem a cada reinício e, na Vercel, cada instância
// teria as suas: o usuário entraria e, na requisição seguinte, cairia numa instância
// que não o conhece.
const DURACAO_PADRAO = 1000 * 60 * 60 * 8;

// Em média, 1 a cada 100 gravações aproveita para apagar as sessões vencidas
const CHANCE_LIMPEZA = 0.01;

function expiracao(sess) {
  const exp = sess && sess.cookie && sess.cookie.expires;
  return exp ? new Date(exp) : new Date(Date.now() + DURACAO_PADRAO);
}

// Adapta uma promessa ao formato de callback que o express-session usa
const comCallback = (promessa, cb = () => {}) => promessa.then(v => cb(null, v), cb);

class SessaoPgStore extends session.Store {
  get(sid, cb) {
    comCallback(
      query("SELECT dados FROM senky.sessoes WHERE sid = $1 AND expira > now()", [sid])
        .then(linhas => (linhas.length ? linhas[0].dados : null)),
      cb);
  }

  set(sid, sess, cb) {
    comCallback((async () => {
      await executar(
        `INSERT INTO senky.sessoes (sid, dados, expira) VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (sid) DO UPDATE SET dados = EXCLUDED.dados, expira = EXCLUDED.expira`,
        [sid, JSON.stringify(sess), expiracao(sess)]);
      if (Math.random() < CHANCE_LIMPEZA) {
        executar(`DELETE FROM senky.sessoes WHERE sid IN
                    (SELECT sid FROM senky.sessoes WHERE expira <= now() LIMIT 500)`)
          .catch(err => console.error("Limpeza de sessões falhou:", err.message));
      }
    })(), cb);
  }

  touch(sid, sess, cb) {
    comCallback(executar("UPDATE senky.sessoes SET expira = $2 WHERE sid = $1", [sid, expiracao(sess)]), cb);
  }

  destroy(sid, cb) {
    comCallback(executar("DELETE FROM senky.sessoes WHERE sid = $1", [sid]), cb);
  }
}

module.exports = { SessaoPgStore };
