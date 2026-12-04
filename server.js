require("dotenv").config({ quiet: true });
const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { SessaoPgStore } = require("./src/sessao-store");
const { logado, paginaAdmin, professorLogado } = require("./src/middleware/auth");
const authRoutes = require("./src/routes/auth");
const treinoRoutes = require("./src/routes/treino");
const exerciciosRoutes = require("./src/routes/exercicios");
const professorAuthRoutes = require("./src/routes/professor-auth");
const professorTreinosRoutes = require("./src/routes/professor-treinos");
const convitesRoutes = require("./src/routes/convites");
const recuperacaoRoutes = require("./src/routes/recuperacao");
const { router: publicoRoutes, protegerLink } = require("./src/routes/publico");

const PORT = process.env.PORT || 3000;
const producao = process.env.NODE_ENV === "production";
const rodandoDireto = require.main === module;

if (!process.env.SESSION_SECRET) {
  const msg = "Defina SESSION_SECRET no arquivo .env (copie o .env.example) ou nas variáveis da Vercel.";
  if (rodandoDireto) {
    console.error(msg);
    process.exit(1);
  }
  // Na Vercel não há terminal: o erro aparece no log da função em vez de derrubar o processo
  throw new Error(msg);
}

const app = express();
app.disable("x-powered-by");
if (producao || process.env.VERCEL) app.set("trust proxy", 1);

// Cabeçalhos de segurança. Só scripts e estilos do próprio site; as fontes vêm do Google.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      ...(producao ? { upgradeInsecureRequests: [] } : {})
    }
  },
  // Sem HSTS no localhost, para não prender o navegador em https durante o desenvolvimento
  strictTransportSecurity: producao ? { maxAge: 31536000, includeSubDomains: true } : false
}));

app.use(express.json({ limit: "10kb" }));
app.use(session({
  name: "senky.sid",
  secret: process.env.SESSION_SECRET,
  store: new SessaoPgStore(),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: producao, maxAge: 1000 * 60 * 60 * 8 }
}));

// Alterações na API só podem vir das telas do próprio site (bloqueia formulário/fetch de outro site)
const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);
app.use("/api", (req, res, next) => {
  if (METODOS_DE_LEITURA.has(req.method)) return next();
  if (req.get("sec-fetch-site") === "cross-site") {
    return res.status(403).json({ erro: "Origem não permitida." });
  }
  const origem = req.get("origin");
  if (origem) {
    let hostOrigem;
    try { hostOrigem = new URL(origem).host; } catch (_) { hostOrigem = null; }
    const hosts = [req.get("x-forwarded-host"), req.get("host")].filter(Boolean);
    if (!hostOrigem || !hosts.includes(hostOrigem)) {
      return res.status(403).json({ erro: "Origem não permitida." });
    }
  }
  next();
});

// Páginas protegidas ficam em /views (fora da pasta pública)
const pagina = (arquivo, ...antes) => [
  ...antes,
  (req, res) => {
    res.set("Cache-Control", "no-store");
    res.sendFile(path.join(__dirname, "views", arquivo));
  }
];

app.get("/", (req, res) =>
  res.redirect(req.session.user ? "/objetivo.html" : "/login-cadastro.html"));

// Quem já está logado não precisa ver o login de novo. A página fica em /views para
// passar por aqui também na Vercel (o que está em /public é entregue direto pela CDN).
app.get("/login-cadastro.html", (req, res, next) =>
  req.session.user ? res.redirect("/objetivo.html") : next(), ...pagina("login-cadastro.html"));

app.get("/objetivo.html", ...pagina("objetivo.html", logado));
app.get("/treino.html", ...pagina("treino.html", logado));
app.get("/exercicios.html", ...pagina("exercicios.html", logado, paginaAdmin));
app.get("/convites.html", ...pagina("convites.html", logado, paginaAdmin));

// ---------- Professor ----------
app.get("/professor/login", (req, res, next) =>
  req.session.professor ? res.redirect("/professor") : next(), ...pagina("professor-login.html"));
app.get("/professor", ...pagina("professor-painel.html", professorLogado));
app.get("/professor/montar", ...pagina("professor-montar.html", professorLogado));

// ---------- Link do aluno (sem login) ----------
app.get("/t/:token", (req, res, next) => { protegerLink(res); next(); }, ...pagina("treino-publico.html"));
// Link único do aluno: todos os treinos dele numa tela só
app.get("/a/:token", (req, res, next) => { protegerLink(res); next(); }, ...pagina("aluno-publico.html"));

app.use("/api", authRoutes);
app.use("/api", treinoRoutes);
app.use("/api", exerciciosRoutes);
app.use("/api", professorAuthRoutes);
app.use("/api", professorTreinosRoutes);
app.use("/api", convitesRoutes);
app.use("/api", recuperacaoRoutes);
app.use("/api", publicoRoutes);
app.use("/api", (req, res) => res.status(404).json({ erro: "Rota não encontrada." }));

// Localmente o Express entrega /public; na Vercel a CDN entrega antes de chegar aqui
app.use(express.static(path.join(__dirname, "public")));

// Erros inesperados: registra no log e responde sem expor detalhes
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "Requisição inválida." });
  console.error(err);
  if (req.path.startsWith("/api")) return res.status(500).json({ erro: "Erro interno. Tente novamente em instantes." });
  res.status(500).send("Erro interno.");
});

// Na Vercel quem recebe as requisições é a função em api/index.js, que importa este app.
// Rodando com npm start, o próprio arquivo sobe o servidor.
if (rodandoDireto) {
  app.listen(PORT, err => {
    if (err) {
      console.error(
        err.code === "EADDRINUSE"
          ? `\nA porta ${PORT} já está em uso. Provavelmente o servidor já está rodando em outro terminal.\nEncerre-o (Ctrl+C nesse terminal) e rode npm start de novo.\n`
          : `\nNão foi possível iniciar o servidor: ${err.message}\n`
      );
      process.exit(1);
    }
    console.log(`SENKY 2.0 rodando em http://localhost:${PORT}`);
  });
}

module.exports = app;
