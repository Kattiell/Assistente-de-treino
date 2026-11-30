const express = require("express");
const rateLimit = require("express-rate-limit");
const { sql, getPool } = require("../db");

const router = express.Router();

// Formato do token gerado em professor-treinos.js (base64url de 32 bytes)
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const limitar = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: "Muitas tentativas. Aguarde alguns minutos." }
});

// Cabeçalhos para o link do aluno: não guardar em cache, não indexar, não vazar o link para outros sites
function protegerLink(res) {
  res.set({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer"
  });
}

// Treino público (somente leitura). Inexistente e desativado recebem a mesma resposta.
router.get("/publico/treinos/:token", limitar, async (req, res) => {
  protegerLink(res);
  const naoDisponivel = () => res.status(404).json({ erro: "Treino indisponível." });

  const token = String(req.params.token);
  if (!TOKEN.test(token)) return naoDisponivel();

  const pool = await getPool();
  const t = await pool.request().input("tk", sql.VarChar(64), token).query(`
    SELECT t.ID, t.NOME AS nome, t.ALUNO_NOME AS aluno, t.OBSERVACOES AS observacoes,
           t.ESQUEMA_BASE AS esquemaBase, t.ATUALIZADO_EM AS atualizado, p.NOME AS professor
    FROM dbo.treinos_professor t
    JOIN dbo.professores p ON p.ID = t.PROFESSOR_ID
    WHERE t.TOKEN = @tk AND t.ATIVO = 1 AND p.ATIVO = 1`);
  if (!t.recordset.length) return naoDisponivel();
  const { ID, ...treino } = t.recordset[0];

  const itens = await pool.request().input("id", sql.Int, ID).query(`
    SELECT e.NOME AS nome, g.NOME AS grupo, mu.NOME AS musculo,
           i.SERIES AS series, i.REPETICOES AS reps, i.DESCANSO AS descanso, i.OBSERVACAO AS observacao
    FROM dbo.treinos_professor_itens i
    JOIN dbo.exercicios e ON e.ID = i.EXERCICIO_ID
    JOIN dbo.grupamentos g ON g.ID = e.GRUPAMENTO_ID
    LEFT JOIN dbo.musculos mu ON mu.ID = e.MUSCULO_ID
    WHERE i.TREINO_ID = @id
    ORDER BY i.ORDEM, i.ID`);
  if (!itens.recordset.length) return naoDisponivel();

  res.json({ ...treino, exercicios: itens.recordset });
});

module.exports = { router, protegerLink };
