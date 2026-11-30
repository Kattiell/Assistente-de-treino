const express = require("express");
const bcrypt = require("bcryptjs");
const { query, DUPLICADO } = require("../db");
const { apiLogado, ehAdmin } = require("../middleware/auth");
const { EMAIL_RE, formatarTelefone, HASH_FALSO } = require("../util");
const { limite } = require("../limite");

const router = express.Router();

const limitar = limite("aluno-auth", { limit: 30 });

// Cria uma sessão nova (evita reaproveitar sessão antiga) e guarda o aluno nela
const iniciarSessao = (req, cliente) => new Promise((ok, falha) => {
  req.session.regenerate(err => {
    if (err) return falha(err);
    req.session.user = { id: cliente.id, nome: cliente.nome, email: cliente.email };
    req.session.save(e => (e ? falha(e) : ok()));
  });
});

router.post("/cadastro", limitar, async (req, res) => {
  const b = req.body || {};
  const nome = String(b.nome ?? "").trim().replace(/\s+/g, " ");
  const email = String(b.email ?? "").trim().toLowerCase();
  const digitos = String(b.telefone ?? "").replace(/\D/g, "");
  const senha = String(b.senha ?? "");
  const confirmacao = String(b.confirmacao ?? "");

  if (nome.length < 3 || nome.length > 100) return res.status(400).json({ erro: "Informe seu nome completo (3 a 100 caracteres)." });
  if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ erro: "Informe um e-mail válido." });
  if (digitos.length < 10 || digitos.length > 11) return res.status(400).json({ erro: "Informe o telefone com DDD." });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter ao menos 8 caracteres." });
  if (Buffer.byteLength(senha) > 72) return res.status(400).json({ erro: "A senha pode ter no máximo 72 caracteres." });
  if (senha !== confirmacao) return res.status(400).json({ erro: "A confirmação não confere com a senha." });

  const existe = await query("SELECT 1 FROM senky.clientes WHERE email = $1", [email]);
  if (existe.length) return res.status(409).json({ erro: "Já existe uma conta com esse e-mail." });

  const hash = await bcrypt.hash(senha, 12);
  let novo;
  try {
    [novo] = await query(
      `INSERT INTO senky.clientes (nome, email, telefone, senha) VALUES ($1, $2, $3, $4)
       RETURNING id, nome, email`,
      [nome, email, formatarTelefone(digitos), hash]);
  } catch (err) {
    if (err.code === DUPLICADO) {
      return res.status(409).json({ erro: "Já existe uma conta com esse e-mail." });
    }
    throw err;
  }

  await iniciarSessao(req, novo);
  res.status(201).json({ ok: true });
});

router.post("/login", limitar, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email ?? "").trim().toLowerCase();
  const senha = String(b.senha ?? "");
  if (!email || !senha) return res.status(400).json({ erro: "Informe e-mail e senha." });

  const [cliente] = await query(
    "SELECT id, nome, email, senha FROM senky.clientes WHERE email = $1", [email]);

  const confere = await bcrypt.compare(senha, cliente ? cliente.senha : HASH_FALSO);
  if (!cliente || !confere) return res.status(401).json({ erro: "E-mail ou senha incorretos." });

  await iniciarSessao(req, cliente);
  res.json({ ok: true });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("senky.sid");
    res.json({ ok: true });
  });
});

router.get("/me", apiLogado, async (req, res) => {
  const { nome, email } = req.session.user;
  res.json({ nome, email, admin: await ehAdmin(req) });
});

module.exports = router;
