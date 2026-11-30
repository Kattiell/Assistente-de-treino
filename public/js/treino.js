const ler = chave => { try { return sessionStorage.getItem(chave); } catch (_) { return null; } };

// Usa a área de "fim" para avisar quando não há treino para mostrar
function mostrarAviso(titulo, texto) {
  $("workout").hidden = true;
  $("fim-titulo").textContent = titulo;
  $("fim-resumo").textContent = texto;
  $("fim").hidden = false;
}

function iniciar(info, treino) {
  aplicarAccent(info);
  $("obj").textContent = info.nome;
  montarPlayer(treino);   // animação de concluir/avançar: treino-player.js
}

// Lê as escolhas do assistente, busca o treino no servidor e inicia
(async function carregar() {
  let grupos = [];
  try { grupos = JSON.parse(ler("grupos") || "[]"); } catch (_) {}
  grupos = grupos.filter(g => /^[a-z_]+$/.test(g));

  let musculos = [];
  try { musculos = JSON.parse(ler("musculos") || "[]"); } catch (_) {}
  musculos = musculos.filter(Number.isInteger);

  const objetivo = ler("objetivo");
  if (!objetivo || !/^[a-z_]+$/.test(objetivo) || !grupos.length) {
    window.location.replace("objetivo.html");
    return;
  }

  $("workout").hidden = true;

  const url = "/api/treino?objetivo=" + encodeURIComponent(objetivo) +
    "&grupos=" + encodeURIComponent(grupos.join(",")) +
    "&musculos=" + encodeURIComponent(musculos.join(","));

  let dados;
  try {
    const r = await api(url);
    if (!r.ok) throw new Error("http " + r.status);
    dados = r.corpo;
  } catch (err) {
    if (err.message !== "sessao") {
      mostrarAviso("Não foi possível montar o treino", "Houve um problema ao buscar os exercícios. Tente novamente em instantes.");
    }
    return;
  }

  if (!dados.exercicios || !dados.exercicios.length) {
    mostrarAviso("Nenhum exercício encontrado", "Não há exercícios cadastrados para essa combinação de objetivo e músculos. Escolha outra combinação.");
    return;
  }

  $("workout").hidden = false;
  iniciar(infoObjetivo(objetivo), dados.exercicios);
})();

// Ao voltar pelo botão do navegador, recarrega: sem sessão, o servidor manda para o login
addEventListener("pageshow", e => { if (e.persisted) window.location.reload(); });
