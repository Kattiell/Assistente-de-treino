// Ponto de entrada na Vercel: todas as rotas que não são arquivo de /public chegam aqui
// (ver rewrites em vercel.json) e são atendidas pelo mesmo app Express do npm start.
module.exports = require("../server");
