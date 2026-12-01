const express = require("express");
const bcrypt = require("bcryptjs");
const { query, transacao, DUPLICADO } = require("../db");
const { apiProfessor } = require("../middleware/auth");
const { EMAIL_RE, formatarTelefone, HASH_FALSO } = require("../util");
const { limite } = require("../limite");
const { hashCodigo, codigoValido } = require("../convites");

const router = express.Router();

const limitar = limite("professor-auth", { limit: 30 });

// Inválido, expirado, revogado, já usado ou de outro e-mail recebem a mesma resposta,
// para não dar pista de qual é o caso
const CONVITE_INVALIDO = "Convite inválido, expirado ou de outro e-mail. Peça um novo ao administrador.";

// Convite pendente, dentro da validade, feito para este e-mail
const SQL_CONVITE = `SELECT id FROM senky.convites_professor
  WHERE codigo_hash = $1 AND email = $2
    AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > now()`;

class ConviteInvalido extends Error {}

// Sessão nova só com o professor (se havia aluno logado neste navegador, ele sai)
const iniciarSessao = (req, p) => new Promise((ok, falha) => {
  req.session.regenerate(err => {
    if (err) return falha(err);
    req.session.professor = { id: p.id, nome: p.nome, email: p.email };
    req.session.save(e => (e ? falha(e) : ok()));
  });
});

// Cadastro só com convite individual: o código vale para o e-mail convidado, uma única vez
router.post("/professor/cadastro", limitar, async (req, res) => {
  const b = req.body || {};
  const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
  const email = String(b.email ?? "").trim().toLowerCase();
  const digitos = String(b.telefone ?? "").replace(/\D/g, "");
  const senha = String(b.senha ?? "");
  const confirmacao = String(b.confirmacao ?? "");
  const convite = String(b.convite ?? "");

  if (nome.length < 3 || nome.length > 100) return res.status(400).json({ erro: "Informe seu nome completo (3 a 100 caracteres)." });
  if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ erro: "Informe um e-mail válido." });
  if (digitos.length < 10 || digitos.length > 11) return res.status(400).json({ erro: "Informe o telefone com DDD." });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter ao menos 8 caracteres." });
  if (Buffer.byteLength(senha) > 72) return res.status(400).json({ erro: "A senha pode ter no máximo 72 caracteres." });
  if (senha !== confirmacao) return res.status(400).json({ erro: "A confirmação não confere com a senha." });
  if (!codigoValido(convite)) return res.status(403).json({ erro: CONVITE_INVALIDO });

  const codigoHash = hashCodigo(convite);
  // Confere antes de gastar o bcrypt; dentro da transação confere de novo, com trava
  const previo = await query(SQL_CONVITE, [codigoHash, email]);
  if (!previo.length) return res.status(403).json({ erro: CONVITE_INVALIDO });

  const existe = await query("SELECT 1 FROM senky.professores WHERE email = $1", [email]);
  if (existe.length) return res.status(409).json({ erro: "Já existe uma conta de professor com esse e-mail." });

  const hash = await bcrypt.hash(senha, 12);
  let novo;
  try {
    novo = await transacao(async c => {
      // FOR UPDATE: dois cadastros ao mesmo tempo com o mesmo convite, só um passa
      const conv = await c.query(SQL_CONVITE + " FOR UPDATE", [codigoHash, email]);
      if (!conv.rows.length) throw new ConviteInvalido();
      const r = await c.query(
        `INSERT INTO senky.professores (nome, email, telefone, senha) VALUES ($1, $2, $3, $4)
         RETURNING id, nome, email`,
        [nome, email, formatarTelefone(digitos), hash]);
      await c.query(
        "UPDATE senky.convites_professor SET usado_em = now(), professor_id = $2 WHERE id = $1",
        [conv.rows[0].id, r.rows[0].id]);
      return r.rows[0];
    });
  } catch (err) {
    if (err instanceof ConviteInvalido) return res.status(403).json({ erro: CONVITE_INVALIDO });
    if (err.code === DUPLICADO) {
      return res.status(409).json({ erro: "Já existe uma conta de professor com esse e-mail." });
    }
    throw err;
  }

  await iniciarSessao(req, novo);
  res.status(201).json({ ok: true });
});

router.post("/professor/login", limitar, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email ?? "").trim().toLowerCase();
  const senha = String(b.senha ?? "");
  if (!email || !senha) return res.status(400).json({ erro: "Informe e-mail e senha." });

  const [p] = await query(
    "SELECT id, nome, email, senha, ativo FROM senky.professores WHERE email = $1", [email]);

  const confere = await bcrypt.compare(senha, p ? p.senha : HASH_FALSO);
  if (!p || !confere) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
  if (!p.ativo) return res.status(403).json({ erro: "Esta conta de professor está desativada." });

  await iniciarSessao(req, p);
  res.json({ ok: true });
});

router.post("/professor/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("senky.sid");
    res.json({ ok: true });
  });
});

router.get("/professor/me", apiProfessor, (req, res) => {
  const { nome, email } = req.session.professor;
  res.json({ nome, email });
});

module.exports = router;
