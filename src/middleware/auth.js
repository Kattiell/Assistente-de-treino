const { sql, getPool } = require("../db");

// Páginas: quem não está logado vai para o login
const logado = (req, res, next) =>
  req.session.user ? next() : res.redirect("/login-cadastro.html");

// API: responde 401 em JSON
const apiLogado = (req, res, next) =>
  req.session.user
    ? next()
    : res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });

// Confere no banco se o aluno logado é administrador (clientes.IS_ADMIN)
async function ehAdmin(req) {
  const u = req.session && req.session.user;
  if (!u) return false;
  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.Int, u.id)
    .query("SELECT TOP 1 IS_ADMIN FROM dbo.clientes WHERE ID = @id");
  return !!(r.recordset[0] && r.recordset[0].IS_ADMIN);
}

const exigirAdmin = async (req, res, next) =>
  (await ehAdmin(req))
    ? next()
    : res.status(403).json({ erro: "Apenas administradores podem cadastrar exercícios." });

const paginaAdmin = async (req, res, next) =>
  (await ehAdmin(req)) ? next() : res.redirect("/objetivo.html");

// ---------- Professor (sessão própria: req.session.professor) ----------

// Páginas do professor: sem login, vai para o login de professor
const professorLogado = (req, res, next) =>
  req.session.professor ? next() : res.redirect("/professor/login");

// API do professor: responde 401 em JSON
const apiProfessor = (req, res, next) =>
  req.session.professor
    ? next()
    : res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });

// Dados de apoio (esquemas, grupamentos, músculos) servem para aluno e professor
const apiAlunoOuProfessor = (req, res, next) =>
  req.session.user || req.session.professor
    ? next()
    : res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });

module.exports = {
  logado, apiLogado, ehAdmin, exigirAdmin, paginaAdmin,
  professorLogado, apiProfessor, apiAlunoOuProfessor
};
