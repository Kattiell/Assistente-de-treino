const crypto = require("crypto");
const express = require("express");
const { query, executar, transacao } = require("../db");
const { apiProfessor } = require("../middleware/auth");
const { CHAVE } = require("../util");
const { limite } = require("../limite");

const router = express.Router();
router.use("/professor/exercicios", apiProfessor);
router.use("/professor/treinos", apiProfessor);
router.use("/professor/alunos", apiProfessor);

const MAX_ITENS = 40;

const limitarEscrita = limite("professor-treinos", {
  limit: 200,
  mensagem: "Muitas alterações em pouco tempo. Aguarde alguns minutos."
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
async function validarTreino(b) {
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
    const e = await query("SELECT 1 FROM senky.esquemas WHERE objetivo = $1", [esquema]);
    if (!e.length) return { erro: "Esquema inválido." };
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
  const [ex] = await query("SELECT COUNT(*)::int AS n FROM senky.exercicios WHERE id = ANY($1::int[])", [ids]);
  if (ex.n !== ids.length) return { erro: "Algum exercício escolhido não existe mais. Recarregue a página." };

  return { dados: { nome, aluno: aluno.valor, observacoes: obs.valor, esquema, itens } };
}

// Grava os itens numa única instrução: uma lista por coluna, abertas lado a lado pelo unnest
async function gravarItens(c, treinoId, itens) {
  await c.query(
    `INSERT INTO senky.treinos_professor_itens
       (treino_id, exercicio_id, ordem, series, repeticoes, descanso, observacao)
     SELECT $1::int, * FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[], $7::text[])`,
    [treinoId,
     itens.map(it => it.exercicioId),
     itens.map((_, i) => i + 1),
     itens.map(it => it.series),
     itens.map(it => it.reps),
     itens.map(it => it.descanso),
     itens.map(it => it.observacao)]);
}

// Liga o treino ao aluno pelo nome (sem diferenciar maiúsculas). Se o aluno ainda não existe
// para este professor, cria com um token novo: é o link único com todos os treinos dele.
async function vincularAluno(c, professorId, nome) {
  if (!nome) return null;
  const r = await c.query(
    `INSERT INTO senky.alunos_professor (professor_id, token, nome)
     VALUES ($1, $2, $3)
     ON CONFLICT (professor_id, lower(nome)) DO UPDATE SET nome = senky.alunos_professor.nome
     RETURNING id, token`,
    [professorId, novoToken(), nome]);
  return r.rows[0];
}

// Biblioteca de exercícios ativos (para montar o treino). O filtro é feito na tela.
router.get("/professor/exercicios", async (req, res) => {
  res.json(await query(`
    SELECT e.id, e.nome, g.chave AS grupo, g.nome AS "grupoNome",
           e.musculo_id AS "musculoId", mu.nome AS musculo
    FROM senky.exercicios e
    JOIN senky.grupamentos g ON g.id = e.grupamento_id
    LEFT JOIN senky.musculos mu ON mu.id = e.musculo_id
    WHERE e.ativo
    ORDER BY g.id, e.ordem, e.id`));
});

// Painel: treinos do professor logado
router.get("/professor/treinos", async (req, res) => {
  res.json(await query(`
    SELECT t.id, t.nome, t.aluno_nome AS aluno, t.token, t.ativo, t.atualizado_em AS atualizado,
           (SELECT COUNT(*)::int FROM senky.treinos_professor_itens i WHERE i.treino_id = t.id) AS exercicios,
           a.id AS "alunoId", a.nome AS "alunoNome", a.token AS "alunoToken", a.ativo AS "alunoAtivo"
    FROM senky.treinos_professor t
    LEFT JOIN senky.alunos_professor a ON a.id = t.aluno_id
    WHERE t.professor_id = $1
    ORDER BY t.atualizado_em DESC, t.id DESC`,
    [req.session.professor.id]));
});

// Um treino completo, para edição
router.get("/professor/treinos/:id", async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const [t] = await query(
    `SELECT t.id, t.nome, t.aluno_nome AS aluno, t.observacoes, t.esquema_base AS "esquemaBase", t.token, t.ativo,
            a.token AS "alunoToken"
     FROM senky.treinos_professor t
     LEFT JOIN senky.alunos_professor a ON a.id = t.aluno_id
     WHERE t.id = $1 AND t.professor_id = $2`,
    [id, req.session.professor.id]);
  if (!t) return res.status(404).json({ erro: "Treino não encontrado." });

  const itens = await query(`
    SELECT i.exercicio_id AS "exercicioId", e.nome, g.nome AS grupo, mu.nome AS musculo,
           i.series, i.repeticoes AS reps, i.descanso, i.observacao
    FROM senky.treinos_professor_itens i
    JOIN senky.exercicios e ON e.id = i.exercicio_id
    JOIN senky.grupamentos g ON g.id = e.grupamento_id
    LEFT JOIN senky.musculos mu ON mu.id = e.musculo_id
    WHERE i.treino_id = $1
    ORDER BY i.ordem, i.id`, [id]);

  res.json({ ...t, itens });
});

// Cria o treino e gera o link
router.post("/professor/treinos", limitarEscrita, async (req, res) => {
  const v = await validarTreino(req.body);
  if (v.erro) return res.status(400).json({ erro: v.erro });
  const d = v.dados;

  const criado = await transacao(async c => {
    const aluno = await vincularAluno(c, req.session.professor.id, d.aluno);
    const r = await c.query(
      `INSERT INTO senky.treinos_professor (professor_id, token, nome, aluno_nome, observacoes, esquema_base, aluno_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, token`,
      [req.session.professor.id, novoToken(), d.nome, d.aluno, d.observacoes, d.esquema, aluno ? aluno.id : null]);
    const novo = r.rows[0];
    await gravarItens(c, novo.id, d.itens);
    return { ...novo, alunoToken: aluno ? aluno.token : null };
  });

  res.status(201).json(criado);
});

// Edita o treino. O token (link) continua o mesmo.
router.put("/professor/treinos/:id", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const v = await validarTreino(req.body);
  if (v.erro) return res.status(400).json({ erro: v.erro });
  const d = v.dados;

  const salvo = await transacao(async c => {
    // Confere o dono antes de criar aluno: treino de outro professor não pode gerar aluno aqui
    const dono = await c.query(
      "SELECT 1 FROM senky.treinos_professor WHERE id = $1 AND professor_id = $2 FOR UPDATE",
      [id, req.session.professor.id]);
    if (!dono.rows.length) return null;
    const aluno = await vincularAluno(c, req.session.professor.id, d.aluno);
    const r = await c.query(
      `UPDATE senky.treinos_professor
       SET nome = $3, aluno_nome = $4, observacoes = $5, esquema_base = $6, aluno_id = $7, atualizado_em = now()
       WHERE id = $1 AND professor_id = $2
       RETURNING token`,
      [id, req.session.professor.id, d.nome, d.aluno, d.observacoes, d.esquema, aluno ? aluno.id : null]);
    await c.query("DELETE FROM senky.treinos_professor_itens WHERE treino_id = $1", [id]);
    await gravarItens(c, id, d.itens);
    return { id, token: r.rows[0].token, alunoToken: aluno ? aluno.token : null };
  });

  if (!salvo) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json(salvo);
});

// Ativa ou desativa o link
router.patch("/professor/treinos/:id/ativo", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  const ativo = req.body && req.body.ativo;
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });
  if (typeof ativo !== "boolean") return res.status(400).json({ erro: "Informe se o treino fica ativo." });

  const n = await executar(
    "UPDATE senky.treinos_professor SET ativo = $3 WHERE id = $1 AND professor_id = $2",
    [id, req.session.professor.id, ativo]);
  if (!n) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json({ id, ativo });
});

// Exclui o treino (os itens saem junto, por cascade)
router.delete("/professor/treinos/:id", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Treino não encontrado." });

  const n = await executar(
    "DELETE FROM senky.treinos_professor WHERE id = $1 AND professor_id = $2",
    [id, req.session.professor.id]);
  if (!n) return res.status(404).json({ erro: "Treino não encontrado." });
  res.json({ ok: true });
});

// Alunos do professor (para sugerir o nome ao montar o treino)
router.get("/professor/alunos", async (req, res) => {
  res.json(await query(`
    SELECT a.id, a.nome, a.token, a.ativo,
           (SELECT COUNT(*)::int FROM senky.treinos_professor t WHERE t.aluno_id = a.id) AS treinos
    FROM senky.alunos_professor a
    WHERE a.professor_id = $1
    ORDER BY lower(a.nome)`,
    [req.session.professor.id]));
});

// Ativa ou desativa o link do aluno (o link de cada treino continua valendo por conta própria)
router.patch("/professor/alunos/:id/ativo", limitarEscrita, async (req, res) => {
  const id = idValido(req.params.id);
  const ativo = req.body && req.body.ativo;
  if (!id) return res.status(404).json({ erro: "Aluno não encontrado." });
  if (typeof ativo !== "boolean") return res.status(400).json({ erro: "Informe se o link do aluno fica ativo." });

  const n = await executar(
    "UPDATE senky.alunos_professor SET ativo = $3 WHERE id = $1 AND professor_id = $2",
    [id, req.session.professor.id, ativo]);
  if (!n) return res.status(404).json({ erro: "Aluno não encontrado." });
  res.json({ id, ativo });
});

module.exports = router;
