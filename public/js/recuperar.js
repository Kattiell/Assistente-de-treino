// Página aberta pelo link do e-mail: /recuperar-senha.html#token=...&tipo=aluno|professor
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const p = new URLSearchParams(location.hash.slice(1));
const token = p.get("token") || "";
const tipo = p.get("tipo") === "professor" ? "professor" : "aluno";
const loginUrl = tipo === "professor" ? "/professor/login" : "/login-cadastro.html";

$("link-login").href = loginUrl;
$("ir-login").href = loginUrl;

// Tira o token da barra de endereço e do histórico assim que a página abre
history.replaceState(null, "", location.pathname);

if (!TOKEN_RE.test(token)) {
  $("area-form").hidden = true;
  $("sem-token").hidden = false;
} else {
  $("form-reset").addEventListener("submit", async e => {
    e.preventDefault();
    const status = $("status");
    const senha = $("senha").value;
    const confirmacao = $("conf").value;
    if (senha.length < 8) return aviso(status, "A senha precisa ter ao menos 8 caracteres.", "erro");
    if (senha !== confirmacao) return aviso(status, "A confirmação não confere com a senha.", "erro");

    const botao = $("form-reset").querySelector("button[type=submit]");
    botao.disabled = true;
    aviso(status, "Salvando…");
    try {
      const r = await post("/api/recuperar/redefinir", { token, tipo, senha, confirmacao }, { semRedirect: true });
      if (r.ok) {
        if (r.corpo && r.corpo.login) $("ir-login").href = r.corpo.login;
        $("area-form").hidden = true;
        $("area-fim").hidden = false;
        return;
      }
      aviso(status, (r.corpo && r.corpo.erro) || "Não foi possível salvar. Peça um novo link.", "erro");
    } catch (_) {
      aviso(status, "Sem conexão com o servidor. Tente novamente.", "erro");
    }
    botao.disabled = false;
  });
}
