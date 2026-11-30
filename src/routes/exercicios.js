const express = require("express");
const { query, transacao, DUPLICADO } = require("../db");
const { apiLogado, exigirAdmin } = require("../middleware/auth");
const { CHAVE } = require("../util");
const { limite } = require("../limite");

const router = express.Router();

const limitarCadastro = limite("exercicios", { limit: 60 });

const JA_EXISTE = "Já existe um exercício com esse nome neste grupamento.";

// Cadastro de exercício (só administrador)
router.post("/exercicios", apiLogado, exigirAdmin, limitarCadastro, async (req, res) => {
  const b = req.body || {};
  const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
  const grupamento = String(b.grupamento ?? "").trim();
  const musculoId = b.musculoId == null || b.musculoId === "" ? null : Number(b.musculoId);
  const esquemas = [...new Set((Array.isArray(b.esquemas) ? b.esquemas : []).map(e => String(e).trim()))];

  if (nome.length < 3 || nome.length > 100) {
    return res.status(400).json({ erro: "Informe um nome com 3 a 100 caracteres." });
  }
  if (!CHAVE.test(grupamento)) return res.status(400).json({ erro: "Escolha o grupamento." });
  if (musculoId !== null && !(Number.isInteger(musculoId) && musculoId > 0 && musculoId < 2147483647)) {
    return res.status(400).json({ erro: "Músculo inválido." });
  }
  if (!esquemas.length || esquemas.length > 10 || !esquemas.every(e => CHAVE.test(e))) {
    return res.status(400).json({ erro: "Selecione ao menos um esquema." });
  }

  const [g] = await query("SELECT id FROM senky.grupamentos WHERE chave = $1", [grupamento]);
  if (!g) return res.status(400).json({ erro: "Grupamento inválido." });

  if (musculoId !== null) {
    const m = await query("SELECT 1 FROM senky.musculos WHERE id = $1 AND grupamento_id = $2", [musculoId, g.id]);
    if (!m.length) return res.status(400).json({ erro: "Esse músculo não pertence ao grupamento escolhido." });
  }

  const es = await query("SELECT id FROM senky.esquemas WHERE objetivo = ANY($1::text[])", [esquemas]);
  if (es.length !== esquemas.length) return res.status(400).json({ erro: "Esquema inválido." });

  const dup = await query("SELECT 1 FROM senky.exercicios WHERE grupamento_id = $1 AND nome = $2", [g.id, nome]);
  if (dup.length) return res.status(409).json({ erro: JA_EXISTE });

  let id;
  try {
    id = await transacao(async c => {
      // Um cadastro por vez em cada grupamento, para dois não pegarem a mesma ORDEM
      await c.query("SELECT pg_advisory_xact_lock(hashtext('senky.exercicios.ordem'), $1)", [g.id]);
      const ins = await c.query(
        `INSERT INTO senky.exercicios (grupamento_id, nome, ordem, ativo, musculo_id)
         SELECT $1::int, $2::text, COALESCE(MAX(ordem), 0) + 1, true, $3::int
         FROM senky.exercicios WHERE grupamento_id = $1
         RETURNING id`,
        [g.id, nome, musculoId]);
      const novo = ins.rows[0].id;
      await c.query(
        `INSERT INTO senky.exercicio_esquema (exercicio_id, esquema_id)
         SELECT $1::int, unnest($2::int[])`,
        [novo, es.map(e => e.id)]);
      return novo;
    });
  } catch (err) {
    if (err.code === DUPLICADO) return res.status(409).json({ erro: JA_EXISTE });
    throw err;
  }

  res.status(201).json({ id, mensagem: "Exercício cadastrado." });
});

module.exports = router;
