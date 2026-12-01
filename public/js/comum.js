// Utilitários compartilhados por todas as telas
const $ = id => document.getElementById(id);

// Chamada à API. 401 volta para o login (a menos que semRedirect seja true).
// Telas do professor indicam o próprio login em <body data-login="...">.
async function api(url, opcoes = {}) {
  const { semRedirect, ...resto } = opcoes;
  const r = await fetch(url, { credentials: "same-origin", ...resto });
  if (r.status === 401 && !semRedirect) {
    window.location.replace(document.body.dataset.login || "/login-cadastro.html");
    throw new Error("sessao");
  }
  let corpo = null;
  try { corpo = await r.json(); } catch (_) {}
  return { ok: r.ok, status: r.status, corpo };
}

const enviarJson = (metodo, url, dados, extra) => api(url, {
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(dados),
  ...extra
});
const post = (url, dados, extra) => enviarJson("POST", url, dados, extra);

function aviso(el, texto, tipo) {
  el.textContent = texto;
  el.className = "status" + (tipo ? " " + tipo : "");
}

// Mostrar/ocultar senha: embrulha cada campo de senha e adiciona um botão (sem estilo inline, por causa da CSP)
(function () {
  function melhorar(inp) {
    if (inp.dataset.olho) return;
    inp.dataset.olho = "1";
    const wrap = document.createElement("div");
    wrap.className = "senha-wrap";
    inp.replaceWith(wrap);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "senha-toggle";
    btn.textContent = "Mostrar";
    btn.setAttribute("aria-label", "Mostrar senha");
    btn.addEventListener("click", () => {
      const revelar = inp.type === "password";
      inp.type = revelar ? "text" : "password";
      btn.textContent = revelar ? "Ocultar" : "Mostrar";
      btn.setAttribute("aria-label", revelar ? "Ocultar senha" : "Mostrar senha");
    });
    wrap.append(inp, btn);
  }
  function rodar() { document.querySelectorAll('input[type="password"]').forEach(melhorar); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", rodar);
  else rodar();
})();
