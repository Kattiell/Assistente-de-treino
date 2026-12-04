const express = require("express");
const { query } = require("../db");
const { limite } = require("../limite");

const router = express.Router();

// Formato do token gerado em professor-treinos.js (base64url de 32 bytes)
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const limitar = limite("publico", { limit: 150 });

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

  const [t] = await query(
    `SELECT t.id, t.nome, t.aluno_nome AS aluno, t.observacoes,
            t.esquema_base AS "esquemaBase", t.atualizado_em AS atualizado, p.nome AS professor,
            CASE WHEN a.ativo THEN a.token END AS "alunoToken"
     FROM senky.treinos_professor t
     JOIN senky.professores p ON p.id = t.professor_id
     LEFT JOIN senky.alunos_professor a ON a.id = t.aluno_id
     WHERE t.token = $1 AND t.ativo AND p.ativo`,
    [token]);
  if (!t) return naoDisponivel();
  const { id, ...treino } = t;

  const exercicios = await query(
    `SELECT e.nome, g.nome AS grupo, mu.nome AS musculo,
            i.series, i.repeticoes AS reps, i.descanso, i.observacao
     FROM senky.treinos_professor_itens i
     JOIN senky.exercicios e ON e.id = i.exercicio_id
     JOIN senky.grupamentos g ON g.id = e.grupamento_id
     LEFT JOIN senky.musculos mu ON mu.id = e.musculo_id
     WHERE i.treino_id = $1
     ORDER BY i.ordem, i.id`,
    [id]);
  if (!exercicios.length) return naoDisponivel();

  res.json({ ...treino, exercicios });
});

// Link do aluno: lista os treinos ativos dele (A, B, C...) para ele escolher qual fazer.
// Inexistente e desativado recebem a mesma resposta.
router.get("/publico/alunos/:token", limitar, async (req, res) => {
  protegerLink(res);
  const naoDisponivel = () => res.status(404).json({ erro: "Link indisponível." });

  const token = String(req.params.token);
  if (!TOKEN.test(token)) return naoDisponivel();

  const [a] = await query(
    `SELECT a.id, a.nome AS aluno, p.nome AS professor
     FROM senky.alunos_professor a
     JOIN senky.professores p ON p.id = a.professor_id
     WHERE a.token = $1 AND a.ativo AND p.ativo`,
    [token]);
  if (!a) return naoDisponivel();

  // Só treinos com o link ativo e com exercícios; os grupamentos ajudam o aluno a escolher
  const treinos = await query(
    `SELECT t.nome, t.token, t.esquema_base AS "esquemaBase", t.atualizado_em AS atualizado,
            COUNT(i.id)::int AS exercicios,
            array_agg(DISTINCT g.nome) AS grupos
     FROM senky.treinos_professor t
     JOIN senky.treinos_professor_itens i ON i.treino_id = t.id
     JOIN senky.exercicios e ON e.id = i.exercicio_id
     JOIN senky.grupamentos g ON g.id = e.grupamento_id
     WHERE t.aluno_id = $1 AND t.ativo
     GROUP BY t.id
     ORDER BY lower(t.nome), t.id`,
    [a.id]);

  res.json({ aluno: a.aluno, professor: a.professor, treinos });
});

module.exports = { router, protegerLink };
