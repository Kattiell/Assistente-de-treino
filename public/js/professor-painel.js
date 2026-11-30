const status = $("status");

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
  const nome = el("h2", null, t.nome);
  const selo = el("span", "selo-status", t.ativo ? "Link ativo" : "Link desativado");
  topo.append(nome, selo);

  const info = el("p", "treino-info");
  const partes = [];
  if (t.aluno) partes.push(`Aluno: ${t.aluno}`);
  partes.push(t.exercicios === 1 ? "1 exercício" : `${t.exercicios} exercícios`);
  const data = dataCurta(t.atualizado);
  if (data) partes.push(`Atualizado em ${data}`);
  info.textContent = partes.join(" | ");

  const acoes = el("div", "treino-acoes");

  const copiar = botao("Copiar link", "", async () => {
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

  const alternar = botao(t.ativo ? "Desativar link" : "Ativar link", "", async () => {
    alternar.disabled = true;
    try {
      const r = await enviarJson("PATCH", `/api/professor/treinos/${t.id}/ativo`, { ativo: !t.ativo });
      if (!r.ok) throw new Error((r.corpo && r.corpo.erro) || "falha");
      t.ativo = r.corpo.ativo;
      li.replaceWith(cartao(t));
      aviso(status, t.ativo
        ? `"${t.nome}" está ativo. O aluno volta a abrir o link.`
        : `"${t.nome}" foi desativado. O link mostra que o treino não está disponível.`, "ok");
    } catch (err) {
      if (err.message !== "sessao") aviso(status, "Não foi possível alterar o link. Tente novamente.", "erro");
      alternar.disabled = false;
    }
  });

  const excluir = botao("Excluir", "perigo", async () => {
    if (!confirm(`Excluir o treino "${t.nome}"? O link deixa de funcionar e não dá para desfazer.`)) return;
    excluir.disabled = true;
    try {
      const r = await api(`/api/professor/treinos/${t.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("falha");
      li.remove();
      aviso(status, `Treino "${t.nome}" excluído.`, "ok");
      if (!$("treinos").children.length) $("vazio").hidden = false;
    } catch (err) {
      if (err.message !== "sessao") aviso(status, "Não foi possível excluir. Tente novamente.", "erro");
      excluir.disabled = false;
    }
  });

  acoes.append(copiar);
  if (t.ativo) acoes.append(zap);
  acoes.append(editar, alternar, excluir);

  li.append(topo, info, acoes);
  return li;
}

(async function carregar() {
  aviso(status, "Carregando seus treinos…");
  try {
    const r = await api("/api/professor/treinos");
    if (!r.ok) throw new Error("falha");
    aviso(status, "");
    if (!r.corpo.length) { $("vazio").hidden = false; return; }
    $("treinos").replaceChildren(...r.corpo.map(cartao));
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Não foi possível carregar seus treinos. Recarregue a página.", "erro");
  }
})();
