// Utilitários das telas do professor (painel e montar treino)

const linkDoTreino = token => `${location.origin}/t/${token}`;
const linkDoAluno = token => `${location.origin}/a/${token}`;

// Mensagem do link único do aluno: uma tela com todos os treinos dele
function linkWhatsAppAluno({ aluno, token }) {
  const saudacao = aluno ? `Olá, ${String(aluno).split(" ")[0]}!` : "Olá!";
  const texto = `${saudacao} Seus treinos estão neste link. É só abrir no celular e escolher o treino do dia: ${linkDoAluno(token)}`;
  return "https://wa.me/?text=" + encodeURIComponent(texto);
}

// Mensagem pronta para o WhatsApp (o professor escolhe o contato no próprio app)
function linkWhatsApp({ nome, aluno, token }) {
  const saudacao = aluno ? `Olá, ${String(aluno).split(" ")[0]}!` : "Olá!";
  const texto = `${saudacao} Seu treino "${nome}" está pronto. É só abrir no celular: ${linkDoTreino(token)}`;
  return "https://wa.me/?text=" + encodeURIComponent(texto);
}

// Copia texto; se a área de transferência não estiver disponível (ex.: http fora do localhost), usa o método antigo
async function copiarTexto(texto) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch (_) { /* tenta o método antigo abaixo */ }
  const area = document.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) {}
  area.remove();
  return ok;
}

// Compartilhamento nativo do celular (só aparece onde existe)
const podeCompartilhar = () => typeof navigator.share === "function";
async function compartilhar({ nome, token }) {
  try { await navigator.share({ title: nome, text: `Treino: ${nome}`, url: linkDoTreino(token) }); }
  catch (_) { /* o professor fechou a janela de compartilhar */ }
}

const dataCurta = iso => {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString("pt-BR");
};

// Cabeçalho: nome do professor e botão Sair
(async () => {
  const sair = $("sair");
  if (sair) {
    sair.addEventListener("click", async () => {
      try { await api("/api/professor/logout", { method: "POST", semRedirect: true }); } catch (_) {}
      window.location.replace("/professor/login");
    });
  }
  try {
    const r = await api("/api/professor/me");
    if (r.ok && $("usuario")) $("usuario").textContent = String(r.corpo.nome).split(" ")[0];
  } catch (_) { /* sem nome no cabeçalho: o resto da tela segue normal */ }
})();

// Ao voltar pelo botão do navegador, recarrega: sem sessão, o servidor manda para o login
addEventListener("pageshow", e => { if (e.persisted) window.location.reload(); });
