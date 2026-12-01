const nodemailer = require("nodemailer");

// Envio de e-mail por SMTP (Gmail, Outlook, ou qualquer servidor).
// Variáveis: SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (true p/ 465), SMTP_USER, SMTP_PASS, MAIL_FROM.
// MAIL_TRANSPORT=console não envia nada: só registra no log (para teste local ou antes de
// configurar o SMTP). Em produção, sem SMTP configurado, enviarEmail lança erro e quem chama
// trata — a resposta ao usuário continua a mesma, para não revelar se o e-mail existe.

let transporte = null;
function getTransporte() {
  if (process.env.MAIL_TRANSPORT === "console") return null;
  if (!transporte) {
    const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = process.env;
    if (!host || !user || !pass) {
      throw new Error("SMTP não configurado: defina SMTP_HOST, SMTP_USER e SMTP_PASS (ou MAIL_TRANSPORT=console).");
    }
    const port = Number(process.env.SMTP_PORT) || 587;
    transporte = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: { user, pass }
    });
  }
  return transporte;
}

async function enviarEmail({ para, assunto, texto, html }) {
  const de = process.env.MAIL_FROM || process.env.SMTP_USER || "SENKY <no-reply@senky>";
  const t = getTransporte();
  if (!t) {
    console.log(`[email:console] para=${para} | assunto=${assunto}\n${texto}\n`);
    return;
  }
  await t.sendMail({ from: de, to: para, subject: assunto, text: texto, html });
}

module.exports = { enviarEmail };

// Testa o login SMTP sem enviar e-mail. Lança se falhar (quem chama trata).
async function verificarSmtp() {
  const t = getTransporte();
  if (!t) return { modo: "console", observacao: "MAIL_TRANSPORT=console: nenhum e-mail é enviado." };
  await t.verify();
  return { modo: "smtp", ok: true };
}
module.exports.verificarSmtp = verificarSmtp;
