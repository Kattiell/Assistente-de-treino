const { query } = require("../db");

// Páginas: quem não está logado vai para o login
const logado = (req, res, next) =>
  req.session.user ? next() : res.redirect("/login-cadastro.html");

// API: responde 401 em JSON
const apiLogado = (req, res, next) =>
  req.session.user
    ? next()
    : res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });

// Quanto tempo a resposta "é admin?" fica guardada na sessão antes de perguntar ao banco de novo
const ADMIN_VALIDADE = 5 * 60 * 1000;

// Confere no banco se o aluno logado é administrador (clientes.is_admin).
// Guarda a resposta na sessão por 5 minutos: tirar o admin no banco vale em até 5 minutos.
async function ehAdmin(req) {
  const u = req.session && req.session.user;
  if (!u) return false;
  if (u.adminAte && Date.now() < u.adminAte) return u.admin === true;

  const [c] = await query("SELECT is_admin FROM senky.clientes WHERE id = $1", [u.id]);
  u.admin = !!(c && c.is_admin);
  u.adminAte = Date.now() + ADMIN_VALIDADE;
  return u.admin;
}

const exigirAdmin = async (req, res, next) =>
  (await ehAdmin(req))
    ? next()
    : res.status(403).json({ erro: "Apenas administradores podem cadastrar exercícios." });

const paginaAdmin = async (req, res, next) =>
  (await ehAdmin(req)) ? next() : res.redirect("/objetivo.html");

// ---------- Professor (sessão própria: req.session.professor) ----------

// Professor logado E com a conta ainda ativa, conferido no banco a cada requisição (consulta
// pela chave primária). Desativar ou apagar o professor encerra o acesso na hora, mesmo para
// quem já estava logado: antes a sessão seguia valendo pelas 8 horas inteiras.
async function professorAtivo(req) {
  const p = req.session && req.session.professor;
  if (!p) return false;
  const [r] = await query("SELECT ativo FROM senky.professores WHERE id = $1", [p.id]);
  if (!r || !r.ativo) {
    delete req.session.professor;
    return false;
  }
  return true;
}

const SESSAO_ENCERRADA = { erro: "Sessão expirada. Faça login novamente." };

// Páginas do professor: sem login (ou com a conta desativada), vai para o login de professor
const professorLogado = async (req, res, next) =>
  (await professorAtivo(req)) ? next() : res.redirect("/professor/login");

// API do professor: responde 401 em JSON
const apiProfessor = async (req, res, next) =>
  (await professorAtivo(req)) ? next() : res.status(401).json(SESSAO_ENCERRADA);

// Dados de apoio (esquemas, grupamentos, músculos) servem para aluno e professor
const apiAlunoOuProfessor = async (req, res, next) =>
  (req.session.user || (await professorAtivo(req))) ? next() : res.status(401).json(SESSAO_ENCERRADA);

module.exports = {
  logado, apiLogado, ehAdmin, exigirAdmin, paginaAdmin,
  professorLogado, apiProfessor, apiAlunoOuProfessor
};
