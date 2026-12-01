const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const { query, transacao } = require("../db");
const { EMAIL_RE, HASH_FALSO } = require("../util");
const { limite } = require("../limite");
const { enviarEmail, verificarSmtp } = require("../email");
const { apiLogado, exigirAdmin } = require("../middleware/auth");

const router = express.Router();

// Dados fixos por tipo de conta. tipo é sempre validado contra estas chaves, então usar
// t.tabela e t.sessao na montagem do SQL é seguro (nunca vem valor do usuário).
const TIPOS = {
  aluno:     { tabela: "clientes",    sessao: "user",      login: "/login-cadastro.html", conta: "sua conta" },
  professor: { tabela: "professores", sessao: "professor", login: "/professor/login",     conta: "sua conta de professor" }
};

const VALIDADE_MIN = 60;                 // o link vale 1 hora
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;  // base64url de 32 bytes
const novoToken = () => crypto.randomBytes(32).toString("base64url");
const hashToken = t => crypto.createHash("sha256").update(String(t)).digest("hex");

// Mesma resposta exista ou não a conta: não revela quais e-mails estão cadastrados
const GENERICA = { ok: true, mensagem: "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha." };
const LINK_INVALIDO = "Link inválido ou expirado. Peça um novo na tela de login.";

class LinkInvalido extends Error {}

const limitarSolicitar = limite("reset-solicitar", { limit: 20 });
const limitarRedefinir = limite("reset-redefinir", { limit: 30 });

function origem(req) {
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = (req.get("x-forwarded-proto") || "").split(",")[0] || (req.secure ? "https" : "http");
  return `${proto}://${host}`;
}

function corpoEmail(nome, conta, link) {
  const ola = nome ? `Olá, ${String(nome).split(" ")[0]}!` : "Olá!";
  const texto = `${ola}\n\nVocê pediu para redefinir a senha de ${conta} no SENKY.\n` +
    `Abra o link abaixo (vale por 1 hora) e escolha uma nova senha:\n\n${link}\n\n` +
    `Se não foi você, ignore este e-mail. Sua senha atual continua valendo.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a2238;line-height:1.6">
    <p>${ola}</p>
    <p>Você pediu para redefinir a senha de ${conta} no <strong>SENKY</strong>.</p>
    <p><a href="${link}" style="display:inline-block;padding:12px 22px;background:#22a7c2;color:#fff;border-radius:8px;text-decoration:none">Criar nova senha</a></p>
    <p style="font-size:13px;color:#667">O link vale por 1 hora. Se o botão não abrir, copie e cole:<br>${link}</p>
    <p style="font-size:13px;color:#667">Se não foi você, ignore este e-mail. Sua senha atual continua valendo.</p>
  </div>`;
  return { texto, html };
}

// Pede o link de recuperação. Sempre responde igual; o envio é feito em segundo plano.
router.post("/recuperar/solicitar", limitarSolicitar, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email ?? "").trim().toLowerCase();
  const tipo = TIPOS[b.tipo] ? b.tipo : "aluno";
  const t = TIPOS[tipo];
  if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ erro: "Informe um e-mail válido." });

  // O envio é feito ANTES de responder: em serverless (Vercel) a função congela assim que
  // responde, então o que ficasse para depois não rodaria. Qualquer erro é registrado e
  // engolido — a resposta é sempre a mesma, exista ou não a conta.
  try {
    const [conta] = await query(`SELECT id, nome FROM senky.${t.tabela} WHERE email = $1`, [email]);
    if (conta) {
      const token = novoToken();
      await transacao(async c => {
        await c.query("DELETE FROM senky.resets_senha WHERE tipo = $1 AND conta_id = $2 AND usado_em IS NULL", [tipo, conta.id]);
        await c.query(
          `INSERT INTO senky.resets_senha (tipo, conta_id, email, token_hash, expira_em)
           VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
          [tipo, conta.id, email, hashToken(token), VALIDADE_MIN]);
      });
      const link = `${origem(req)}/recuperar-senha.html#token=${token}&tipo=${tipo}`;
      const { texto, html } = corpoEmail(conta.nome, t.conta, link);
      await enviarEmail({ para: email, assunto: "Recuperar a senha — SENKY", texto, html });
    }
  } catch (err) {
    console.error("Recuperação de senha:", err.message);
  }

  res.json(GENERICA);
});

// Define a nova senha a partir do token do link
router.post("/recuperar/redefinir", limitarRedefinir, async (req, res) => {
  const b = req.body || {};
  const tipo = TIPOS[b.tipo] ? b.tipo : null;
  const token = String(b.token ?? "");
  const senha = String(b.senha ?? "");
  const confirmacao = String(b.confirmacao ?? "");

  if (!tipo || !TOKEN_RE.test(token)) return res.status(400).json({ erro: LINK_INVALIDO });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter ao menos 8 caracteres." });
  if (Buffer.byteLength(senha) > 72) return res.status(400).json({ erro: "A senha pode ter no máximo 72 caracteres." });
  if (senha !== confirmacao) return res.status(400).json({ erro: "A confirmação não confere com a senha." });

  const t = TIPOS[tipo];
  const [reg] = await query(
    `SELECT id FROM senky.resets_senha
     WHERE token_hash = $1 AND tipo = $2 AND usado_em IS NULL AND expira_em > now()`,
    [hashToken(token), tipo]);
  // Compara com um hash falso quando o link não presta, para gastar um tempo parecido
  if (!reg) { await bcrypt.compare(senha, HASH_FALSO); return res.status(400).json({ erro: LINK_INVALIDO }); }

  const hash = await bcrypt.hash(senha, 12);
  try {
    const login = await transacao(async c => {
      // FOR UPDATE: dois envios do mesmo link ao mesmo tempo, só um vale
      const r = await c.query(
        "SELECT conta_id FROM senky.resets_senha WHERE id = $1 AND usado_em IS NULL AND expira_em > now() FOR UPDATE",
        [reg.id]);
      if (!r.rows.length) throw new LinkInvalido();
      const contaId = r.rows[0].conta_id;
      await c.query(`UPDATE senky.${t.tabela} SET senha = $2 WHERE id = $1`, [contaId, hash]);
      await c.query("UPDATE senky.resets_senha SET usado_em = now() WHERE id = $1", [reg.id]);
      await c.query("DELETE FROM senky.resets_senha WHERE tipo = $1 AND conta_id = $2 AND usado_em IS NULL", [tipo, contaId]);
      // Derruba as sessões abertas dessa conta: quem estava logado com a senha antiga sai
      await c.query(`DELETE FROM senky.sessoes WHERE (dados->'${t.sessao}'->>'id')::int = $1`, [contaId]);
      return t.login;
    });
    res.json({ ok: true, login });
  } catch (err) {
    if (err instanceof LinkInvalido) return res.status(400).json({ erro: LINK_INVALIDO });
    throw err;
  }
});

// Diagnóstico do SMTP (só administrador). Não envia e-mail nem revela a senha:
// mostra tamanho e se tem espaço, para achar o erro de configuração do Gmail.
router.get("/recuperar/diagnostico", apiLogado, exigirAdmin, async (req, res) => {
  const pass = process.env.SMTP_PASS || "";
  const config = {
    SMTP_HOST: process.env.SMTP_HOST || "(vazio)",
    SMTP_PORT: process.env.SMTP_PORT || "(padrão 587)",
    SMTP_USER_definido: !!process.env.SMTP_USER,
    SMTP_PASS_tamanho: pass.length,
    SMTP_PASS_tem_espaco: /\s/.test(pass),
    MAIL_FROM: process.env.MAIL_FROM || "(vazio, usa SMTP_USER)",
    MAIL_TRANSPORT: process.env.MAIL_TRANSPORT || "smtp"
  };
  try {
    const envio = await verificarSmtp();
    res.json({ ok: true, envio, config });
  } catch (err) {
    res.json({ ok: false, erro: err.message, config });
  }
});

module.exports = router;
