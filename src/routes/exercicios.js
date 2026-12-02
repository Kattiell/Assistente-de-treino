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

  // Aceita a lista nova (musculoIds) e, por compatibilidade, o campo antigo (musculoId)
  const brutos = Array.isArray(b.musculoIds) ? b.musculoIds
    : (b.musculoId == null || b.musculoId === "" ? [] : [b.musculoId]);
  const musculoIds = [...new Set(brutos.map(Number))];
  const esquemas = [...new Set((Array.isArray(b.esquemas) ? b.esquemas : []).map(e => String(e).trim()))];

  if (nome.length < 3 || nome.length > 100) {
    return res.status(400).json({ erro: "Informe um nome com 3 a 100 caracteres." });
  }
  if (!CHAVE.test(grupamento)) return res.status(400).json({ erro: "Escolha o grupamento." });
  if (musculoIds.length > 20 ||
      !musculoIds.every(n => Number.isInteger(n) && n > 0 && n < 2147483647)) {
    return res.status(400).json({ erro: "Músculo inválido." });
  }
  if (!esquemas.length || esquemas.length > 10 || !esquemas.every(e => CHAVE.test(e))) {
    return res.status(400).json({ erro: "Selecione ao menos um esquema." });
  }

  const [g] = await query("SELECT id FROM senky.grupamentos WHERE chave = $1", [grupamento]);
  if (!g) return res.status(400).json({ erro: "Grupamento inválido." });

  if (musculoIds.length) {
    const m = await query(
      "SELECT id FROM senky.musculos WHERE id = ANY($1::int[]) AND grupamento_id = $2",
      [musculoIds, g.id]);
    if (m.length !== musculoIds.length) {
      return res.status(400).json({ erro: "Algum músculo não pertence ao grupamento escolhido." });
    }
  }

  const es = await query("SELECT id FROM senky.esquemas WHERE objetivo = ANY($1::text[])", [esquemas]);
  if (es.length !== esquemas.length) return res.status(400).json({ erro: "Esquema inválido." });

  const dup = await query("SELECT 1 FROM senky.exercicios WHERE grupamento_id = $1 AND nome = $2", [g.id, nome]);
  if (dup.length) return res.status(409).json({ erro: JA_EXISTE });

  // O primeiro músculo escolhido vira o principal (rótulo e desenho); todos entram na tabela nova
  const principal = musculoIds.length ? musculoIds[0] : null;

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
        [g.id, nome, principal]);
      const novo = ins.rows[0].id;
      await c.query(
        `INSERT INTO senky.exercicio_esquema (exercicio_id, esquema_id)
         SELECT $1::int, unnest($2::int[])`,
        [novo, es.map(e => e.id)]);
      if (musculoIds.length) {
        await c.query(
          `INSERT INTO senky.exercicio_musculo (exercicio_id, musculo_id)
           SELECT $1::int, unnest($2::int[])`,
          [novo, musculoIds]);
      }
      return novo;
    });
  } catch (err) {
    if (err.code === DUPLICADO) return res.status(409).json({ erro: JA_EXISTE });
    throw err;
  }

  res.status(201).json({ id, mensagem: "Exercício cadastrado." });
});

module.exports = router;
