const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { sql, getPool } = require("../db");
const { apiProfessor } = require("../middleware/auth");
const { CHAVE, inParams } = require("../util");

const router = express.Router();
router.use("/professor/exercicios", apiProfessor);
router.use("/professor/treinos", apiProfessor);

const MAX_ITENS = 40;

const limitarEscrita = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: "Muitas alterações em pouco tempo. Aguarde alguns minutos." }
});

// 32 bytes aleatórios = 43 caracteres no link, impossível de adivinhar
const novoToken = () => crypto.randomBytes(32).toString("base64url");

const idValido = v => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
};

// Texto opcional: vazio vira null; maior que o limite é erro
function textoOpcional(valor, max) {
  const t = String(valor ?? "").trim();
  if (!t) return { valor: null };
  if (t.length > max) return { erro: true };
  return { valor: t };
}

// Valida o corpo de criação/edição. Devolve { dados } ou { erro }.
async function validarTreino(pool, b) {
  b = b || {};
  const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
  if (nome.length < 3 || nome.length > 100) return { erro: "Informe o nome do treino (3 a 100 caracteres)." };

  const aluno = textoOpcional(String(b.aluno ?? "").replace(/\s+/g, " "), 100);
  if (aluno.erro) return { erro: "O nome do aluno pode ter no máximo 100 caracteres." };

  const obs = textoOpcional(b.observacoes, 1000);
  if (obs.erro) return { erro: "As observações podem ter no máximo 1000 caracteres." };

  let esquema = String(b.esquemaBase ?? "").trim() || null;
  if (esquema) {
    if (!CHAVE.test(esquema)) return { erro: "Esquema inválido." };
    const e = await pool.request().input("o", sql.VarChar(50), esquema)
      .query("SELECT 1 AS ok FROM dbo.esquemas WHERE OBJETIVO = @o");
    if (!e.recordset.length) return { erro: "Esquema inválido." };
  }

  if (!Array.isArray(b.itens) || !b.itens.length) return { erro: "Adicione ao menos um exercício." };
  if (b.itens.length > MAX_ITENS) return { erro: `O treino pode ter no máximo ${MAX_ITENS} exercícios.` };

  const itens = [];
  for (const [i, it] of b.itens.entries()) {
    const pos = `Exercício ${i + 1}`;
    const exercicioId = idValido(it && it.exercicioId);
    if (!exercicioId) return { erro: `${pos}: exercício inválido.` };
    const campos = {};
    for (const [chave, rotulo] of [["series", "séries"], ["reps", "repetições"], ["descanso", "descanso"]]) {
      const v = String(it[chave] ?? "").trim();
      if (!v) return { erro: `${pos}: informe ${rotulo}.` };
      if (v.length > 20) return { erro: `${pos}: ${rotulo} pode ter no máximo 20 caracteres.` };
      campos[chave] = v;
    }
    const o = textoOpcional(it.observacao, 300);
    if (o.erro) return { erro: `${pos}: a observação pode ter no máximo 300 caracteres.` };
    itens.push({ exercicioId, ...campos, observacao: o.valor });
  }

  // Todos os exercícios precisam existir no banco
  const ids = [...new Set(itens.map(i => i.exercicioId))];
  const rq = pool.request();
  const inIds = inParams(rq, "x", ids, sql.Int);
  const ex = await rq.query(`SELECT COUNT(*) AS n FROM dbo.exercicios WHERE ID IN (${inIds})`);
  if (ex.recordset[0].n !== ids.length) return { erro: "Algum exercício escolhido não existe mais. Recarregue a página." };

  return { dados: { nome, aluno: aluno.valor, observacoes: obs.valor, esquema, itens } };
}

// Grava os itens numa única instrução (até 40 × 7 parâmetros, bem abaixo do limite do SQL Server)
async function gravarItens(tx, treinoId, itens) {
  const rq = new sql.Request(tx).input("t", sql.Int, treinoId);
  const linhas = itens.map((it, i) => {
    rq.input(`e${i}`, sql.Int, it.exercicioId)
      .input(`o${i}`, sql.Int, i + 1)
      .input(`s${i}`, sql.NVarChar(20), it.series)
      .input(`r${i}`, sql.NVarChar(20), it.reps)
      .input(`d${i}`, sql.NVarChar(20), it.descanso)
      .input(`b${i}`, sql.NVarChar(300), it.observacao);
    return `(@t, @e${i}, @o${i}, @s${i}, @r${i}, @d${i}, @b${i})`;
  });
  await rq.query(`INSERT INTO dbo.treinos_professor_itens
    (TREINO_ID, EXERCICIO_ID, ORDEM, SERIES, REPETICOES, DESCANSO, OBSERVACAO)
    VALUES ${linhas.join(", ")}`);
}

async function emTransacao(pool, fn) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const r = await fn(tx);
    await tx.commit();
    return r;
  } catch (err) {
    try { await tx.rollback(); } catch (_) {}
    throw err;
  }
}

// Biblioteca de exercícios ativos (para montar o treino). O filtro é feito na tela.
router.get("/professor/exercicios", async (req, res) => {
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT e.ID AS id, e.NOME AS nome, g.CHAVE AS grupo, g.NOME AS grupoNome,
           e.MUSCULO_ID AS musculoId, mu.NOME AS musculo
    FROM dbo.exercicios e
    JOIN dbo.grupamentos g ON g.ID = e.GRUPAMENTO_ID
    LEFT JOIN dbo.musculos mu ON mu.ID = e.MUSCULO_ID
    WHERE e.ATIVO = 1
    ORDER BY g.ID, e.ORDEM, e.ID`);
  res.json(r.recordset);
});

// Painel: treinos do professor logado
router.get("/professor/treinos", async (req, res) => {
  const pool = await getPool();
  const r = await pool.request().input("p", sql.Int, req.session.professor.id).query(`
    SELECT t.ID AS id, t.NOME AS nome, t.ALUNO_NOME AS aluno, t.TOKEN AS token,
           t.ATIVO AS ativo, t.ATUALIZADO_EM AS atualizado,
           (SELECT COUNT(*) FROM dbo.treinos_professor_itens i WHERE i.TREINO_ID = t.ID) AS exercicios
    FROM dbo.treinos_professor t
    WHERE t.PROFESSOR_ID = @p
    ORDER BY t.ATUALIZADO_EM DESC, t.ID DESC`);
  res.json(r.recordset.map(t => ({ ...t, ativo: !!t.ativo })));
});

// Um treino completo, para edição
router.get("/professor/treinos/:id", async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const pool = await getPool();
  const t = await pool.request().input("id", sql.Int, id).input("p", sql.Int, req.session.professor.id)
    .query(`SELECT ID AS id, NOME AS nome, ALUNO_NOME AS aluno, OBSERVACOES AS observacoes,
                   ESQUEMA_BASE AS esquemaBase, TOKEN AS token, ATIVO AS ativo
            FROM dbo.treinos_professor WHERE ID = @id AND PROFESSOR_ID = @p`);
  if (!t.recordset.length) return res.status(404).json({ erro: "Treino não encontrado." });

  const itens = await pool.request().input("id", sql.Int, id).query(`
    SELECT i.EXERCICIO_ID AS exercicioId, e.NOME AS nome, g.NOME AS grupo, mu.NOME AS musculo,
           i.SERIES AS series, i.REPETICOES AS reps, i.DESCANSO AS descanso, i.OBSERVACAO AS observacao
    FROM dbo.treinos_professor_itens i
    JOIN dbo.exercicios e ON e.ID = i.EXERCICIO_ID
    JOIN dbo.grupamentos g ON g.ID = e.GRUPAMENTO_ID
    LEFT JOIN dbo.musculos mu ON mu.ID = e.MUSCULO_ID
    WHERE i.TREINO_ID = @id
    ORDER BY i.ORDEM, i.ID`);

  res.json({ ...t.recordset[0], ativo: !!t.recordset[0].ativo, itens: itens.recordset });
});

// Cria o treino e gera o link
router.post("/professor/treinos", limitarEscrita, async (req, res) => {
  const pool = await getPool();
  const v = await validarTreino(pool, req.body);
  if (v.erro) return res.status(400).json({ erro: v.erro });
  const d = v.dados;

  const criado = await emTransacao(pool, async tx => {
    const r = await new sql.Request(tx)
      .input("p", sql.Int, req.session.professor.id)
      .input("tk", sql.VarChar(64), novoToken())
      .input("n", sql.NVarChar(100), d.nome)
      .input("a", sql.NVarChar(100), d.aluno)
      .input("o", sql.NVarChar(1000), d.observacoes)
      .input("e", sql.VarChar(50), d.esquema)
      .query(`INSERT INTO dbo.treinos_professor (PROFESSOR_ID, TOKEN, NOME, ALUNO_NOME, OBSERVACOES, ESQUEMA_BASE)
              OUTPUT INSERTED.ID AS id, INSERTED.TOKEN AS token
              VALUES (@p, @tk, @n, @a, @o, @e)`);
    const novo = r.recordset[0];
    await gravarItens(tx, novo.id, d.itens);
    return novo;
  });

  res.status(201).json({ id: criado.id, token: criado.token });
});

// Edita o treino. O token (link) continua o mesmo.
router.put("/professor/treinos/:id", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const pool = await getPool();
  const v = await validarTreino(pool, req.body);
  if (v.erro) return res.status(400).json({ erro: v.erro });
  const d = v.dados;

  const token = await emTransacao(pool, async tx => {
    const r = await new sql.Request(tx)
      .input("id", sql.Int, id)
      .input("p", sql.Int, req.session.professor.id)
      .input("n", sql.NVarChar(100), d.nome)
      .input("a", sql.NVarChar(100), d.aluno)
      .input("o", sql.NVarChar(1000), d.observacoes)
      .input("e", sql.VarChar(50), d.esquema)
      .query(`UPDATE dbo.treinos_professor
              SET NOME = @n, ALUNO_NOME = @a, OBSERVACOES = @o, ESQUEMA_BASE = @e, ATUALIZADO_EM = SYSUTCDATETIME()
              OUTPUT INSERTED.TOKEN AS token
              WHERE ID = @id AND PROFESSOR_ID = @p`);
    if (!r.recordset.length) return null;
    await new sql.Request(tx).input("id", sql.Int, id)
      .query("DELETE FROM dbo.treinos_professor_itens WHERE TREINO_ID = @id");
    await gravarItens(tx, id, d.itens);
    return r.recordset[0].token;
  });

  if (!token) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json({ id, token });
});

// Ativa ou desativa o link
router.patch("/professor/treinos/:id/ativo", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  const ativo = req.body && req.body.ativo;
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });
  if (typeof ativo !== "boolean") return res.status(400).json({ erro: "Informe se o treino fica ativo." });

  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.Int, id).input("p", sql.Int, req.session.professor.id).input("a", sql.Bit, ativo)
    .query("UPDATE dbo.treinos_professor SET ATIVO = @a WHERE ID = @id AND PROFESSOR_ID = @p");
  if (!r.rowsAffected[0]) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json({ id, ativo });
});

// Exclui o treino (os itens saem junto, por cascade)
router.delete("/professor/treinos/:id", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const pool = await getPool();
  const r = await pool.request().input("id", sql.Int, id).input("p", sql.Int, req.session.professor.id)
    .query("DELETE FROM dbo.treinos_professor WHERE ID = @id AND PROFESSOR_ID = @p");
  if (!r.rowsAffected[0]) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json({ ok: true });
});

module.exports = router;
