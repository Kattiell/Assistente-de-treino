// Link do aluno: /t/<token>. Sem login; somente leitura.
const token = decodeURIComponent(location.pathname.split("/")[2] || "");
const CHAVE_PROGRESSO = "senky:treino:" + token;
const VALIDADE_PROGRESSO = 12 * 60 * 60 * 1000;   // depois de 12 h, o treino recomeça do primeiro exercício

// Progresso guardado só neste aparelho. Se o professor editar o treino, o progresso antigo é ignorado.
function lerProgresso(versao) {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_PROGRESSO) || "null");
    if (!p || p.v !== versao || Date.now() - p.em > VALIDADE_PROGRESSO) return 0;
    return Number.isInteger(p.feitos) ? p.feitos : 0;
  } catch (_) { return 0; }
}
function salvarProgresso(versao, feitos) {
  try { localStorage.setItem(CHAVE_PROGRESSO, JSON.stringify({ v: versao, feitos, em: Date.now() })); } catch (_) {}
}
function recomecar() {
  try { localStorage.removeItem(CHAVE_PROGRESSO); } catch (_) {}
  location.reload();
}

function indisponivel(titulo, texto) {
  $("carregando").hidden = true;
  if (titulo) $("indisp-titulo").textContent = titulo;
  if (texto) $("indisp-texto").textContent = texto;
  $("indisponivel").hidden = false;
  document.title = "Treino indisponível - SENKY";
}

(async function carregar() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { indisponivel(); return; }

  let r;
  try {
    r = await api("/api/publico/treinos/" + encodeURIComponent(token), { semRedirect: true });
  } catch (_) {
    indisponivel("Sem conexão", "Não foi possível carregar o treino. Confira a internet e abra o link de novo.");
    return;
  }
  if (r.status === 429) {
    indisponivel("Muitas tentativas", "Aguarde alguns minutos e abra o link de novo.");
    return;
  }
  if (!r.ok || !r.corpo || !Array.isArray(r.corpo.exercicios) || !r.corpo.exercicios.length) {
    indisponivel();
    return;
  }

  const t = r.corpo;
  aplicarAccent(t.esquemaBase ? infoObjetivo(t.esquemaBase) : { cor: "#22e1ff", rgb: "34,225,255" });

  document.title = `${t.nome} - SENKY`;
  $("t-nome").textContent = t.nome;
  $("t-professor").textContent = `Treino montado por ${t.professor}`;
  // Treino que faz parte do link do aluno: volta para a lista com todos os treinos dele
  if (t.alunoToken) { $("t-voltar").href = "/a/" + encodeURIComponent(t.alunoToken); $("t-voltar").hidden = false; }
  if (t.aluno) { $("t-aluno").textContent = `Para ${t.aluno}`; $("t-aluno").hidden = false; }
  if (t.observacoes) { $("t-obs-texto").textContent = t.observacoes; $("t-obs").hidden = false; }
  const total = t.exercicios.length;
  $("t-qtd").textContent = total === 1 ? "1 exercício" : `${total} exercícios`;

  const versao = String(t.atualizado);
  const feitos = lerProgresso(versao);

  $("carregando").hidden = true;
  $("intro").hidden = false;
  $("cabeca").hidden = false;
  $("workout").hidden = false;
  if (feitos > 0 && feitos < total) $("retomar").hidden = false;

  montarPlayer(t.exercicios, {
    inicio: feitos,
    aoAvancar: n => {
      salvarProgresso(versao, n);
      if (n >= total) $("retomar").hidden = true;
    }
  });
})();

$("recomecar").addEventListener("click", recomecar);
$("recomecar-topo").addEventListener("click", recomecar);
