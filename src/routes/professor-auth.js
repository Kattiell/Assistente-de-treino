const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const { query, DUPLICADO } = require("../db");
const { apiProfessor } = require("../middleware/auth");
const { EMAIL_RE, formatarTelefone, HASH_FALSO } = require("../util");
const { limite } = require("../limite");

const router = express.Router();

const limitar = limite("professor-auth", { limit: 30 });

// Compara o código de convite em tempo constante (não revela quantos caracteres acertou)
function conviteConfere(informado) {
  const esperado = process.env.PROFESSOR_CONVITE || "";
  if (!esperado) return false;
  const a = crypto.createHash("sha256").update(String(informado)).digest();
  const b = crypto.createHash("sha256").update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

// Sessão nova só com o professor (se havia aluno logado neste navegador, ele sai)
const iniciarSessao = (req, p) => new Promise((ok, falha) => {
  req.session.regenerate(err => {
    if (err) return falha(err);
    req.session.professor = { id: p.id, nome: p.nome, email: p.email };
    req.session.save(e => (e ? falha(e) : ok()));
  });
});

router.post("/professor/cadastro", limitar, async (req, res) => {
  if (!process.env.PROFESSOR_CONVITE) {
    return res.status(403).json({ erro: "O cadastro de professores está fechado no momento." });
  }

  const b = req.body || {};
  const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
  const email = String(b.email ?? "").trim().toLowerCase();
  const digitos = String(b.telefone ?? "").replace(/\D/g, "");
  const senha = String(b.senha ?? "");
  const confirmacao = String(b.confirmacao ?? "");
  const convite = String(b.convite ?? "").trim();

  if (nome.length < 3 || nome.length > 100) return res.status(400).json({ erro: "Informe seu nome completo (3 a 100 caracteres)." });
  if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ erro: "Informe um e-mail válido." });
  if (digitos.length < 10 || digitos.length > 11) return res.status(400).json({ erro: "Informe o telefone com DDD." });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter ao menos 8 caracteres." });
  if (Buffer.byteLength(senha) > 72) return res.status(400).json({ erro: "A senha pode ter no máximo 72 caracteres." });
  if (senha !== confirmacao) return res.status(400).json({ erro: "A confirmação não confere com a senha." });
  if (!conviteConfere(convite)) return res.status(403).json({ erro: "Código de convite inválido." });

  const existe = await query("SELECT 1 FROM senky.professores WHERE email = $1", [email]);
  if (existe.length) return res.status(409).json({ erro: "Já existe uma conta de professor com esse e-mail." });

  const hash = await bcrypt.hash(senha, 12);
  let novo;
  try {
    [novo] = await query(
      `INSERT INTO senky.professores (nome, email, telefone, senha) VALUES ($1, $2, $3, $4)
       RETURNING id, nome, email`,
      [nome, email, formatarTelefone(digitos), hash]);
  } catch (err) {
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
