// Player de treino: mostra um exercício por vez; "Concluir" marca, anima e passa ao próximo.
// Usado pela tela do aluno logado (treino.js) e pelo link do professor (treino-publico.js).
// Elementos esperados: ex, concluir, lista, ex-grupo, ex-nome, ex-series, ex-reps, ex-desc,
// prog-txt, barra, workout, fim, fim-titulo, fim-resumo. Opcional: ex-obs (observação do exercício).

const rotuloExercicio = t => (t.musculo ? `${t.grupo} – ${t.musculo}` : t.grupo);

// opcoes.inicio: quantos exercícios já foram concluídos (para retomar)
// opcoes.aoAvancar(concluidos): chamado a cada exercício concluído
function montarPlayer(treino, opcoes = {}) {
  const { aoAvancar } = opcoes;
  const total = treino.length;
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ex = $("ex"), botao = $("concluir"), lista = $("lista"), obs = $("ex-obs");
  let atual = Math.min(Math.max(opcoes.inicio | 0, 0), total), ocupado = false;

  // Lista lateral (texto inserido como texto, nunca como HTML)
  lista.replaceChildren();
  treino.forEach((t, i) => {
    const li = document.createElement("li");

    const n = document.createElement("span");
    n.className = "n";
    n.textContent = i + 1;

    const nome = document.createElement("span");
    nome.className = "nome";
    nome.append(t.nome);
    const small = document.createElement("small");
    small.textContent = rotuloExercicio(t);
    nome.append(small);

    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${t.series} × ${t.reps}`;

    li.append(n, nome, meta);
    lista.appendChild(li);
  });
  const itens = [...lista.children];

  const marcarFeito = i => {
    itens[i].classList.remove("atual");
    itens[i].classList.add("feito");
    itens[i].querySelector(".n").textContent = "✓";
  };
  for (let i = 0; i < atual; i++) marcarFeito(i);

  function mostrar() {
    const t = treino[atual];
    $("ex-grupo").textContent = rotuloExercicio(t);
    $("ex-nome").textContent = t.nome;
    $("ex-series").textContent = t.series;
    $("ex-reps").textContent = t.reps;
    $("ex-desc").textContent = t.descanso;
    if (obs) { obs.textContent = t.observacao || ""; obs.hidden = !t.observacao; }

    // Corpo com o músculo trabalhado (se a página tiver o espaço e a lib estiver carregada)
    const alvoCorpo = $("ex-corpo");
    if (alvoCorpo && typeof corpoDoExercicio === "function") {
      const fig = corpoDoExercicio(t.grupo, t.musculo);
      alvoCorpo.replaceChildren(...(fig ? [fig] : []));
      alvoCorpo.hidden = !fig;
    }

    $("prog-txt").textContent = `Exercício ${atual + 1} de ${total}`;
    $("barra").style.width = (atual / total * 100) + "%";

    itens.forEach((li, i) => li.classList.toggle("atual", i === atual));
    lista.scrollTo({ top: Math.max(itens[atual].offsetTop - 60, 0), behavior: reduzido ? "auto" : "smooth" });
  }

  function finalizar() {
    $("barra").style.width = "100%";
    $("prog-txt").textContent = `${total} de ${total} concluídos`;
    $("workout").hidden = true;
    $("fim").hidden = false;
    const nomes = [...new Set(treino.map(t => t.grupo))].join(", ");
    $("fim-titulo").textContent = "Treino concluído";
    $("fim-resumo").textContent = `Você concluiu ${total} exercícios de ${nomes}. Bom trabalho!`;
    $("fim-titulo").focus();
  }

  botao.addEventListener("click", () => {
    if (ocupado) return;
    ocupado = true;
    botao.disabled = true;

    // Marca o exercício atual como concluído na lista
    marcarFeito(atual);

    ex.classList.add("sai");
    setTimeout(() => {
      ex.classList.remove("sai");
      atual++;
      if (aoAvancar) aoAvancar(atual);
      if (atual >= total) { finalizar(); return; }

      mostrar();
      ex.classList.add("entra");
      ex.addEventListener("animationend", () => {
        ex.classList.remove("entra");
        ocupado = false;
        botao.disabled = false;
        botao.focus();
      }, { once: true });
      if (reduzido) { ex.classList.remove("entra"); ocupado = false; botao.disabled = false; }
    }, reduzido ? 0 : 500);
  });

  if (atual >= total) finalizar();
  else mostrar();
}
