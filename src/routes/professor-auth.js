const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { sql, getPool } = require("../db");
const { apiProfessor } = require("../middleware/auth");
const { EMAIL_RE, formatarTelefone } = require("../util");

const router = express.Router();

// Usado para gastar o mesmo tempo quando o e-mail não existe (não revela quais e-mails têm conta)
const HASH_FALSO = bcrypt.hashSync("senky-hash-falso-professor", 12);

const limitar = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: "Muitas tentativas. Aguarde alguns minutos." }
});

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
    req.session.professor = { id: p.ID, nome: p.NOME, email: p.EMAIL };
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

  const pool = await getPool();
  const existe = await pool.request().input("e", sql.VarChar(100), email)
    .query("SELECT 1 AS ok FROM dbo.professores WHERE EMAIL = @e");
  if (existe.recordset.length) return res.status(409).json({ erro: "Já existe uma conta de professor com esse e-mail." });

  const hash = await bcrypt.hash(senha, 12);
  let novo;
  try {
    const r = await pool.request()
      .input("n", sql.NVarChar(100), nome)
      .input("e", sql.VarChar(100), email)
      .input("t", sql.VarChar(20), formatarTelefone(digitos))
      .input("s", sql.VarChar(100), hash)
      .query(`INSERT INTO dbo.professores (NOME, EMAIL, TELEFONE, SENHA)
              OUTPUT INSERTED.ID AS ID, INSERTED.NOME AS NOME, INSERTED.EMAIL AS EMAIL
              VALUES (@n, @e, @t, @s)`);
    novo = r.recordset[0];
  } catch (err) {
    if (err.number === 2627 || err.number === 2601) {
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

  const pool = await getPool();
  const r = await pool.request().input("e", sql.VarChar(100), email)
    .query("SELECT TOP 1 ID, NOME, EMAIL, SENHA, ATIVO FROM dbo.professores WHERE EMAIL = @e");
  const p = r.recordset[0];

  const confere = await bcrypt.compare(senha, p ? p.SENHA : HASH_FALSO);
  if (!p || !confere) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
  if (!p.ATIVO) return res.status(403).json({ erro: "Esta conta de professor está desativada." });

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
