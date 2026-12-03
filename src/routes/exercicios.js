const express = require("express");
const { query, transacao, DUPLICADO } = require("../db");
const { apiLogado, exigirAdmin } = require("../middleware/auth");
const { CHAVE } = require("../util");
const { limite } = require("../limite");

const router = express.Router();

const limitarCadastro = limite("exercicios", { limit: 60 });

const JA_EXISTE = "Já existe um exercício com esse nome neste grupamento.";
const JA_EXCLUIDO = "Já existiu um exercício com esse nome neste grupamento. Ele foi excluído, " +
  "mas continua em treinos de professores. Use outro nome.";

// Exercícios ativos de um grupamento, para a lista de cadastrados (só administrador)
router.get("/exercicios", apiLogado, exigirAdmin, async (req, res) => {
  const grupamento = String(req.query.grupamento ?? "").trim();
  if (!CHAVE.test(grupamento)) return res.status(400).json({ erro: "Escolha o grupamento." });

  const linhas = await query(
    `SELECT e.id, e.nome,
            COALESCE((SELECT array_agg(m.nome ORDER BY (m.id = e.musculo_id) DESC, m.id)
                      FROM senky.exercicio_musculo em
                      JOIN senky.musculos m ON m.id = em.musculo_id
                      WHERE em.exercicio_id = e.id), '{}') AS musculos,
            COALESCE((SELECT array_agg(s.objetivo ORDER BY s.id)
                      FROM senky.exercicio_esquema ee
                      JOIN senky.esquemas s ON s.id = ee.esquema_id
                      WHERE ee.exercicio_id = e.id), '{}') AS esquemas
     FROM senky.exercicios e
     JOIN senky.grupamentos g ON g.id = e.grupamento_id
     WHERE g.chave = $1 AND e.ativo
     ORDER BY e.ordem DESC`,
    [grupamento]);
  res.json(linhas);
});

// Exclusão de exercício (só administrador). Se já estiver em treino de professor, não dá para
// apagar (o link do aluno quebraria): ele é só desativado e some dos treinos novos.
router.delete("/exercicios/:id", apiLogado, exigirAdmin, limitarCadastro, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id >= 2147483647) {
    return res.status(400).json({ erro: "Exercício inválido." });
  }

  const resultado = await transacao(async c => {
    const ex = await c.query("SELECT ativo FROM senky.exercicios WHERE id = $1 FOR UPDATE", [id]);
    if (!ex.rows.length || !ex.rows[0].ativo) return "nao-existe";
    const uso = await c.query("SELECT 1 FROM senky.treinos_professor_itens WHERE exercicio_id = $1 LIMIT 1", [id]);
    if (uso.rows.length) {
      await c.query("UPDATE senky.exercicios SET ativo = false WHERE id = $1", [id]);
      return "desativado";
    }
    await c.query("DELETE FROM senky.exercicios WHERE id = $1", [id]);   // esquemas e músculos vão junto (cascade)
    return "apagado";
  });

  if (resultado === "nao-existe") return res.status(404).json({ erro: "Exercício não encontrado." });
  res.json({
    id,
    resultado,
    mensagem: resultado === "apagado" ? "Exercício excluído."
      : "Exercício excluído dos treinos novos. Ele continua nos treinos de professores que já o usam."
  });
});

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

  const [dup] = await query("SELECT ativo FROM senky.exercicios WHERE grupamento_id = $1 AND nome = $2", [g.id, nome]);
  if (dup) return res.status(409).json({ erro: dup.ativo ? JA_EXISTE : JA_EXCLUIDO });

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
