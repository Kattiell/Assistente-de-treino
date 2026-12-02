const express = require("express");
const { query } = require("../db");
const { apiLogado, apiAlunoOuProfessor } = require("../middleware/auth");
const { CHAVE, lista } = require("../util");
const { emCache } = require("../cache");

const router = express.Router();

// Esquemas, grupamentos e músculos só mudam direto no banco: 1 minuto de cache poupa consultas
const CACHE_REFERENCIA = 60 * 1000;

const buscarEsquemas = emCache(CACHE_REFERENCIA, () => query(
  "SELECT objetivo AS chave, series, repeticoes AS reps, descanso FROM senky.esquemas ORDER BY id"));

const buscarGrupamentos = emCache(CACHE_REFERENCIA, async () => {
  const [g, m] = await Promise.all([
    query("SELECT id, chave, nome FROM senky.grupamentos ORDER BY id"),
    query("SELECT grupamento_id, nome FROM senky.musculos ORDER BY id")
  ]);
  return g.map(x => ({
    chave: x.chave,
    nome: x.nome,
    musculos: m.filter(y => y.grupamento_id === x.id).map(y => y.nome)
  }));
});

// Esquemas: objetivo, séries, repetições e descanso
router.get("/esquemas", apiAlunoOuProfessor, async (req, res) => {
  res.json(await buscarEsquemas());
});

// Grupamentos com os nomes dos músculos de cada um
router.get("/grupamentos", apiAlunoOuProfessor, async (req, res) => {
  res.json(await buscarGrupamentos());
});

// Músculos dos grupamentos pedidos. Com ?objetivo=..., só os que têm exercício nesse esquema.
router.get("/musculos", apiAlunoOuProfessor, async (req, res) => {
  const grupos = lista(req.query.grupos).filter(g => CHAVE.test(g));
  const objetivo = String(req.query.objetivo ?? "").trim();
  if (!grupos.length) return res.status(400).json({ erro: "Informe ao menos um grupamento." });
  if (objetivo && !CHAVE.test(objetivo)) return res.status(400).json({ erro: "Objetivo inválido." });

  // Sem objetivo ($2 nulo), traz todos os músculos dos grupamentos
  const musculos = await query(
    `SELECT m.id, m.nome, g.chave AS grupo
     FROM senky.musculos m
     JOIN senky.grupamentos g ON g.id = m.grupamento_id
     WHERE g.chave = ANY($1::text[])
       AND ($2::text IS NULL OR EXISTS (
         SELECT 1 FROM senky.exercicio_musculo em
         JOIN senky.exercicios e ON e.id = em.exercicio_id
         JOIN senky.exercicio_esquema ee ON ee.exercicio_id = e.id
         JOIN senky.esquemas s ON s.id = ee.esquema_id
         WHERE em.musculo_id = m.id AND e.ativo AND s.objetivo = $2))
     ORDER BY g.id, m.id`,
    [grupos, objetivo || null]);
  res.json(musculos);
});

// Monta o treino: esquema (séries, repetições, descanso) + grupamentos + músculos.
// Em cada grupamento: se algum músculo dele foi escolhido, filtra por eles; senão traz o grupamento todo.
router.get("/treino", apiLogado, async (req, res) => {
  const objetivo = String(req.query.objetivo ?? "").trim();
  const grupos = lista(req.query.grupos).filter(g => CHAVE.test(g));
  const musculos = lista(req.query.musculos, 60).map(Number)
    .filter(n => Number.isInteger(n) && n > 0 && n < 2147483647);
  if (!CHAVE.test(objetivo) || !grupos.length) {
    return res.status(400).json({ erro: "Informe o objetivo e ao menos um grupamento." });
  }

  const [esquema] = await query(
    "SELECT id, series, repeticoes, descanso FROM senky.esquemas WHERE objetivo = $1", [objetivo]);
  if (!esquema) return res.status(404).json({ erro: "Objetivo não encontrado." });

  // Lista de músculos vazia: nenhum grupamento tem músculo escolhido, então o NOT EXISTS libera todos
  const linhas = await query(
    `SELECT e.id, e.nome, g.chave AS grupo, g.nome AS "grupoNome", mu.nome AS musculo
     FROM senky.exercicios e
     JOIN senky.grupamentos g ON g.id = e.grupamento_id
     JOIN senky.exercicio_esquema ee ON ee.exercicio_id = e.id AND ee.esquema_id = $1
     LEFT JOIN senky.musculos mu ON mu.id = e.musculo_id
     WHERE e.ativo AND g.chave = ANY($2::text[])
       AND (EXISTS (SELECT 1 FROM senky.exercicio_musculo em
                    WHERE em.exercicio_id = e.id AND em.musculo_id = ANY($3::int[]))
            OR NOT EXISTS (SELECT 1 FROM senky.musculos f
                           WHERE f.grupamento_id = e.grupamento_id AND f.id = ANY($3::int[])))
     ORDER BY e.ordem, e.id`,
    [esquema.id, grupos, musculos]);

  // Mantém a ordem em que os grupamentos foram escolhidos (a ordenação é estável)
  const exercicios = linhas
    .sort((a, b) => grupos.indexOf(a.grupo) - grupos.indexOf(b.grupo))
    .map(x => ({
      id: x.id,
      nome: x.nome,
      grupo: x.grupoNome,
      musculo: x.musculo,
      series: esquema.series,
      reps: esquema.repeticoes,
      descanso: esquema.descanso
    }));

  res.json({ objetivo, exercicios });
});

module.exports = router;
