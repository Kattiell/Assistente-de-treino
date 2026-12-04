const status = $("status");
let treinos = [];   // lista vinda da API; a tela é redesenhada a partir dela

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

function botao(texto, classe, aoClicar) {
  const b = el("button", "btn ghost mini " + (classe || ""), texto);
  b.type = "button";
  b.addEventListener("click", aoClicar);
  return b;
}

function cartao(t) {
  const li = el("li", "treino" + (t.ativo ? "" : " inativo"));

  const topo = el("div", "treino-topo");
  const nome = el("h3", null, t.nome);
  const selo = el("span", "selo-status", t.ativo ? "Link ativo" : "Link desativado");
  topo.append(nome, selo);

  const info = el("p", "treino-info");
  const partes = [];
  partes.push(t.exercicios === 1 ? "1 exercício" : `${t.exercicios} exercícios`);
  const data = dataCurta(t.atualizado);
  if (data) partes.push(`Atualizado em ${data}`);
  info.textContent = partes.join(" | ");

  const acoes = el("div", "treino-acoes");

  const copiar = botao(t.alunoToken ? "Copiar link deste treino" : "Copiar link", "", async () => {
    const link = linkDoTreino(t.token);
    if (await copiarTexto(link)) aviso(status, `Link de "${t.nome}" copiado.`, "ok");
    else prompt("Copie o link do treino:", link);
  });

  const zap = el("a", "btn ghost mini", "WhatsApp");
  zap.href = linkWhatsApp(t);
  zap.target = "_blank";
  zap.rel = "noopener noreferrer";

  const editar = el("a", "btn ghost mini", "Editar");
  editar.href = "/professor/montar?id=" + encodeURIComponent(t.id);

  const alternar = botao(t.ativo ? "Desativar" : "Ativar", "", async () => {
    alternar.disabled = true;
    try {
      const r = await enviarJson("PATCH", `/api/professor/treinos/${t.id}/ativo`, { ativo: !t.ativo });
      if (!r.ok) throw new Error((r.corpo && r.corpo.erro) || "falha");
      t.ativo = r.corpo.ativo;
      render();
      aviso(status, t.ativo
        ? `"${t.nome}" está ativo. O aluno volta a ver este treino.`
        : `"${t.nome}" foi desativado. Ele some da lista do aluno e o link dele mostra que não está disponível.`, "ok");
    } catch (err) {
      if (err.message !== "sessao") aviso(status, "Não foi possível alterar o treino. Tente novamente.", "erro");
      alternar.disabled = false;
    }
  });

  const excluir = botao("Excluir", "perigo", async () => {
    if (!confirm(`Excluir o treino "${t.nome}"? Ele sai da lista do aluno, o link deixa de funcionar e não dá para desfazer.`)) return;
    excluir.disabled = true;
    try {
      const r = await api(`/api/professor/treinos/${t.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("falha");
      treinos = treinos.filter(x => x !== t);
      render();
      aviso(status, `Treino "${t.nome}" excluído.`, "ok");
    } catch (err) {
      if (err.message !== "sessao") aviso(status, "Não foi possível excluir. Tente novamente.", "erro");
      excluir.disabled = false;
    }
  });

  acoes.append(copiar);
  // Treino de aluno é enviado pelo link do aluno; o WhatsApp avulso fica só para treino sem aluno
  if (t.ativo && !t.alunoToken) acoes.append(zap);
  acoes.append(editar, alternar, excluir);

  li.append(topo, info, acoes);
  return li;
}

// Um bloco por aluno: o link único dele no topo e os treinos (A, B, C...) embaixo
function blocoAluno(a) {
  const sec = el("section", "aluno" + (a.ativo ? "" : " inativo"));
  const cab = el("div", "aluno-cab");

  const titulo = el("div", "aluno-titulo");
  titulo.append(el("h2", null, a.nome));
  const ativos = a.treinos.filter(t => t.ativo).length;
  const resumo = a.treinos.length === 1 ? "1 treino" : `${a.treinos.length} treinos`;
  titulo.append(el("p", "aluno-info", a.ativo
    ? `${resumo} | ${ativos === 1 ? "1 aparece" : `${ativos} aparecem`} no link do aluno`
    : `${resumo} | Link do aluno desativado`));
  cab.append(titulo);

  const acoes = el("div", "treino-acoes");
  const copiar = botao("Copiar link do aluno", "destaque", async () => {
    const link = linkDoAluno(a.token);
    if (await copiarTexto(link)) aviso(status, `Link com todos os treinos de ${a.nome} copiado.`, "ok");
    else prompt("Copie o link do aluno:", link);
  });
  const zap = el("a", "btn ghost mini", "WhatsApp");
  zap.href = linkWhatsAppAluno({ aluno: a.nome, token: a.token });
  zap.target = "_blank";
  zap.rel = "noopener noreferrer";
  const ver = el("a", "btn ghost mini", "Ver como o aluno");
  ver.href = linkDoAluno(a.token);
  ver.target = "_blank";
  ver.rel = "noopener noreferrer";

  const alternar = botao(a.ativo ? "Desativar link do aluno" : "Ativar link do aluno", "", async () => {
    alternar.disabled = true;
    try {
      const r = await enviarJson("PATCH", `/api/professor/alunos/${a.id}/ativo`, { ativo: !a.ativo });
      if (!r.ok) throw new Error((r.corpo && r.corpo.erro) || "falha");
      treinos.filter(t => t.alunoId === a.id).forEach(t => { t.alunoAtivo = r.corpo.ativo; });
      render();
      aviso(status, r.corpo.ativo
        ? `O link de ${a.nome} está ativo de novo.`
        : `O link de ${a.nome} foi desativado. Os links de cada treino continuam valendo.`, "ok");
    } catch (err) {
      if (err.message !== "sessao") aviso(status, "Não foi possível alterar o link do aluno. Tente novamente.", "erro");
      alternar.disabled = false;
    }
  });

  if (a.ativo) acoes.append(copiar, zap, ver);
  acoes.append(alternar);
  cab.append(acoes);

  const ul = el("ul", "treinos");
  ul.setAttribute("aria-label", `Treinos de ${a.nome}`);
  ul.append(...a.treinos.map(cartao));

  sec.append(cab, ul);
  return sec;
}

function blocoSemAluno(lista) {
  const sec = el("section", "aluno sem-aluno");
  const cab = el("div", "aluno-cab");
  const titulo = el("div", "aluno-titulo");
  titulo.append(
    el("h2", null, "Treinos sem aluno"),
    el("p", "aluno-info", "Cada um tem só o link próprio. Edite e informe o aluno para o treino entrar no link único dele."));
  cab.append(titulo);
  const ul = el("ul", "treinos");
  ul.setAttribute("aria-label", "Treinos sem aluno");
  ul.append(...lista.map(cartao));
  sec.append(cab, ul);
  return sec;
}

function render() {
  const alunos = new Map();
  const soltos = [];
  for (const t of treinos) {
    if (!t.alunoId) { soltos.push(t); continue; }
    if (!alunos.has(t.alunoId)) {
      alunos.set(t.alunoId, { id: t.alunoId, nome: t.alunoNome, token: t.alunoToken, ativo: t.alunoAtivo, treinos: [] });
    }
    alunos.get(t.alunoId).treinos.push(t);
  }
  // Treinos de cada aluno na mesma ordem que ele vê no link (A, B, C...)
  const porNome = (x, y) => x.nome.localeCompare(y.nome, "pt-BR", { sensitivity: "base" });
  alunos.forEach(a => a.treinos.sort(porNome));

  const blocos = [...alunos.values()].sort(porNome).map(blocoAluno);
  if (soltos.length) blocos.push(blocoSemAluno(soltos));
  $("alunos").replaceChildren(...blocos);
  $("vazio").hidden = treinos.length > 0;
}

(async function carregar() {
  aviso(status, "Carregando seus treinos…");
  try {
    const r = await api("/api/professor/treinos");
    if (!r.ok) throw new Error("falha");
    aviso(status, "");
    treinos = r.corpo;
    render();
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Não foi possível carregar seus treinos. Recarregue a página.", "erro");
  }
})();
