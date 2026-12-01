const express = require("express");
const { query, executar, transacao } = require("../db");
const { apiLogado, exigirAdmin } = require("../middleware/auth");
const { EMAIL_RE } = require("../util");
const { limite } = require("../limite");
const { novoCodigo, hashCodigo } = require("../convites");

// Convites de professor (só administrador). Cada convite vale para um e-mail, uma vez,
// até a data de validade. O código aparece só na resposta de criação: o banco guarda o hash.
const router = express.Router();
router.use("/admin/convites", apiLogado, exigirAdmin);

const limitar = limite("convites", { limit: 60 });

const DIAS_PADRAO = 7;
const DIAS_MAX = 30;

const idValido = v => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
};

// Lista os convites mais recentes com a situação de cada um
router.get("/admin/convites", async (req, res) => {
  res.json(await query(`
    SELECT c.id, c.email, c.criado_em AS "criadoEm", c.expira_em AS "expiraEm", c.usado_em AS "usadoEm",
           p.nome AS professor,
           CASE WHEN c.revogado_em IS NOT NULL THEN 'revogado'
                WHEN c.usado_em IS NOT NULL THEN 'usado'
                WHEN c.expira_em <= now() THEN 'expirado'
                ELSE 'pendente' END AS situacao
    FROM senky.convites_professor c
    LEFT JOIN senky.professores p ON p.id = c.professor_id
    ORDER BY c.criado_em DESC, c.id DESC
    LIMIT 100`));
});

// Gera um convite para um e-mail. Convites pendentes anteriores desse e-mail deixam de valer.
router.post("/admin/convites", limitar, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email ?? "").trim().toLowerCase();
  const dias = b.dias == null || b.dias === "" ? DIAS_PADRAO : Number(b.dias);

  if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ erro: "Informe o e-mail do professor." });
  if (!Number.isInteger(dias) || dias < 1 || dias > DIAS_MAX) {
    return res.status(400).json({ erro: `A validade vai de 1 a ${DIAS_MAX} dias.` });
  }

  const ja = await query("SELECT 1 FROM senky.professores WHERE email = $1", [email]);
  if (ja.length) return res.status(409).json({ erro: "Esse e-mail já tem conta de professor." });

  const codigo = novoCodigo();
  const convite = await transacao(async c => {
    await c.query(
      `UPDATE senky.convites_professor SET revogado_em = now()
       WHERE email = $1 AND usado_em IS NULL AND revogado_em IS NULL`, [email]);
    const r = await c.query(
      `INSERT INTO senky.convites_professor (codigo_hash, email, criado_por, expira_em)
       VALUES ($1, $2, $3, now() + make_interval(days => $4))
       RETURNING id, email, expira_em AS "expiraEm"`,
      [hashCodigo(codigo), email, req.session.user.id, dias]);
    return r.rows[0];
  });

  res.status(201).json({ ...convite, codigo });
});

// Revoga um convite que ainda não foi usado
router.delete("/admin/convites/:id", limitar, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ erro: "Convite não encontrado." });
  const n = await executar(
    `UPDATE senky.convites_professor SET revogado_em = now()
     WHERE id = $1 AND usado_em IS NULL AND revogado_em IS NULL`, [id]);
  if (!n) return res.status(404).json({ erro: "Esse convite não está mais pendente." });
  res.json({ ok: true });
});

module.exports = router;
