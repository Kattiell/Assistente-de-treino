// Montar / editar treino do professor
const MAX_ITENS = 40;
const params = new URLSearchParams(location.search);

const estado = {
  id: null,            // preenchido ao editar ou depois do primeiro salvamento
  token: null,
  alunoToken: null,
  esquemas: {},        // chave -> { series, reps, descanso }
  biblioteca: [],      // exercícios ativos
  itens: [],           // { uid, exercicioId, nome, grupo, musculo, series, reps, descanso, observacao }
  sujo: false
};
let proximoUid = 1;

const status = $("status");
const reduzMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const anunciar = texto => { $("anuncio").textContent = ""; setTimeout(() => { $("anuncio").textContent = texto; }, 30); };
const rotulo = x => (x.musculo ? `${x.grupo} – ${x.musculo}` : x.grupo);
const semAcento = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

function opcao(select, valor, texto) {
  const o = document.createElement("option");
  o.value = valor;
  o.textContent = texto;
  select.append(o);
}

function marcarSujo() { estado.sujo = true; }
addEventListener("beforeunload", e => {
  if (estado.sujo) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Esquema (valores iniciais) ----------

function valoresIniciais() {
  const e = estado.esquemas[$("esquema").value];
  return e ? { series: e.series, reps: e.reps, descanso: e.descanso } : { series: "", reps: "", descanso: "" };
}

function atualizarCor() {
  const chave = $("esquema").value;
  aplicarAccent(chave ? infoObjetivo(chave) : { cor: "#22e1ff", rgb: "34,225,255" });
}

$("esquema").addEventListener("change", () => { atualizarCor(); marcarSujo(); });

$("aplicar-esquema").addEventListener("click", () => {
  const v = valoresIniciais();
  if (!$("esquema").value) { aviso(status, "Escolha os valores iniciais primeiro.", "erro"); $("esquema").focus(); return; }
  if (!confirm("Trocar séries, repetições e descanso de todos os exercícios pelos valores iniciais? As observações continuam.")) return;
  estado.itens.forEach(it => Object.assign(it, v));
  marcarSujo();
  renderItens();
  aviso(status, "Valores iniciais aplicados a todos os exercícios.", "ok");
});

// ---------- Biblioteca de exercícios ----------

function preencherFiltros() {
  const grupos = [];
  estado.biblioteca.forEach(x => { if (!grupos.some(g => g.chave === x.grupo)) grupos.push({ chave: x.grupo, nome: x.grupoNome }); });
  const sel = $("f-grupo");
  sel.replaceChildren();
  opcao(sel, "", "Todos");
  grupos.forEach(g => opcao(sel, g.chave, g.nome));
}

function preencherMusculos() {
  const sel = $("f-musculo");
  const grupo = $("f-grupo").value;
  sel.replaceChildren();
  opcao(sel, "", "Todos");
  if (!grupo) { sel.disabled = true; return; }
  const vistos = new Map();
  estado.biblioteca
    .filter(x => x.grupo === grupo && x.musculoId)
    .forEach(x => vistos.set(x.musculoId, x.musculo));
  vistos.forEach((nome, id) => opcao(sel, id, nome));
  sel.disabled = vistos.size === 0;
}

function renderBiblioteca() {
  const grupo = $("f-grupo").value;
  const musculo = Number($("f-musculo").value) || null;
  const busca = semAcento($("f-busca").value.trim());

  const lista = estado.biblioteca.filter(x =>
    (!grupo || x.grupo === grupo) &&
    (!musculo || x.musculoId === musculo) &&
    (!busca || semAcento(x.nome).includes(busca)));

  const ul = $("biblioteca");
  ul.replaceChildren(...lista.map(x => {
    const li = el("li", "bib-item");
    const texto = el("div", "bib-texto");
    texto.append(el("strong", null, x.nome), el("small", null, rotulo({ grupo: x.grupoNome, musculo: x.musculo })));

    const vezes = estado.itens.filter(i => i.exercicioId === x.id).length;
    if (vezes) texto.append(el("span", "no-treino", vezes === 1 ? "No treino" : `No treino ${vezes} vezes`));

    const b = el("button", "btn mini add", "Adicionar");
    b.type = "button";
    b.setAttribute("aria-label", `Adicionar ${x.nome}`);
    b.addEventListener("click", () => adicionar(x));
    li.append(texto, b);
    return li;
  }));
  $("bib-vazio").hidden = lista.length > 0;
}

$("f-grupo").addEventListener("change", () => { preencherMusculos(); renderBiblioteca(); });
$("f-musculo").addEventListener("change", renderBiblioteca);
$("f-busca").addEventListener("input", renderBiblioteca);

function adicionar(x) {
  if (estado.itens.length >= MAX_ITENS) {
    aviso(status, `O treino pode ter no máximo ${MAX_ITENS} exercícios.`, "erro");
    return;
  }
  estado.itens.push({
    uid: proximoUid++,
    exercicioId: x.id,
    nome: x.nome,
    grupo: x.grupoNome,
    musculo: x.musculo,
    ...valoresIniciais(),
    observacao: ""
  });
  marcarSujo();
  renderItens();
  renderBiblioteca();
  aviso(status, "");
  anunciar(`${x.nome} adicionado. ${estado.itens.length} no treino.`);
}

// ---------- Exercícios do treino ----------

function campoItem(it, chave, rotuloTxt, max, classe) {
  const c = el("div", "campo " + (classe || ""));
  const id = `${chave}-${it.uid}`;
  const label = el("label", null, rotuloTxt);
  label.htmlFor = id;
  const input = document.createElement("input");
  input.type = "text";
  input.id = id;
  input.maxLength = max;
  input.autocomplete = "off";
  input.value = it[chave] ?? "";
  input.dataset.campo = chave;
  input.addEventListener("input", () => {
    it[chave] = input.value;
    input.removeAttribute("aria-invalid");
    marcarSujo();
  });
  c.append(label, input);
  return c;
}

function botaoIcone(texto, rotuloAria, acao, desativado) {
  const b = el("button", "icone", texto);
  b.type = "button";
  b.setAttribute("aria-label", rotuloAria);
  b.dataset.acao = acao;
  b.disabled = !!desativado;
  return b;
}

function renderItens() {
  const ol = $("itens");
  const total = estado.itens.length;

  ol.replaceChildren(...estado.itens.map((it, i) => {
    const li = el("li", "item");
    li.dataset.uid = it.uid;

    const cab = el("div", "item-cab");
    const n = el("span", "n", String(i + 1));
    n.setAttribute("aria-hidden", "true");
    const nome = el("div", "item-nome");
    nome.append(el("strong", null, it.nome), el("small", null, rotulo(it)));

    const ordem = el("div", "item-ordem");
    ordem.append(
      botaoIcone("↑", `Subir ${it.nome}`, "subir", i === 0),
      botaoIcone("↓", `Descer ${it.nome}`, "descer", i === total - 1),
      botaoIcone("✕", `Remover ${it.nome}`, "remover")
    );
    cab.append(n, nome, ordem);

    const campos = el("div", "item-campos");
    campos.append(
      campoItem(it, "series", "Séries", 20),
      campoItem(it, "reps", "Repetições", 20),
      campoItem(it, "descanso", "Descanso", 20),
      campoItem(it, "observacao", "Observação (opcional)", 300, "obs")
    );

    li.append(cab, campos);
    return li;
  }));

  $("qtd").textContent = total;
  $("itens-vazio").hidden = total > 0;
  $("aplicar-esquema").hidden = total < 2;
  $("salvar").disabled = total === 0;
}

// Subir / descer / remover (um único ouvinte para a lista toda)
$("itens").addEventListener("click", e => {
  const b = e.target.closest("button[data-acao]");
  if (!b) return;
  const uid = Number(b.closest(".item").dataset.uid);
  const i = estado.itens.findIndex(x => x.uid === uid);
  if (i < 0) return;
  const acao = b.dataset.acao;
  const it = estado.itens[i];

  if (acao === "remover") {
    estado.itens.splice(i, 1);
    marcarSujo();
    renderItens();
    renderBiblioteca();
    anunciar(`${it.nome} removido. ${estado.itens.length} no treino.`);
    // Foco vai para o próximo item (ou o anterior, ou o título da lista)
    const vizinho = estado.itens[i] || estado.itens[i - 1];
    const alvo = vizinho && document.querySelector(`.item[data-uid="${vizinho.uid}"] [data-acao="remover"]`);
    (alvo || $("sel-titulo")).focus();
    return;
  }

  const destino = acao === "subir" ? i - 1 : i + 1;
  if (destino < 0 || destino >= estado.itens.length) return;
  [estado.itens[i], estado.itens[destino]] = [estado.itens[destino], estado.itens[i]];
  marcarSujo();
  renderItens();
  anunciar(`${it.nome} agora é o ${destino + 1}º exercício.`);

  // Mantém o foco no mesmo botão do item movido (ou no outro, se chegou na ponta)
  const li = document.querySelector(`.item[data-uid="${uid}"]`);
  const mesmo = li.querySelector(`[data-acao="${acao}"]`);
  const outro = li.querySelector(`[data-acao="${acao === "subir" ? "descer" : "subir"}"]`);
  (mesmo.disabled ? outro : mesmo).focus();
  if (!reduzMovimento()) {
    li.classList.add("movido");
    li.addEventListener("animationend", () => li.classList.remove("movido"), { once: true });
  }
});


["nome", "aluno", "observacoes"].forEach(id => $(id).addEventListener("input", () => {
  $(id).removeAttribute("aria-invalid");
  marcarSujo();
}));

// ---------- Salvar ----------

function validar() {
  const nome = $("nome").value.trim().replace(/\s+/g, " ");
  if (nome.length < 3) {
    $("nome").setAttribute("aria-invalid", "true");
    $("nome").focus();
    return { erro: "Informe o nome do treino (ao menos 3 caracteres)." };
  }
  if (!estado.itens.length) return { erro: "Adicione ao menos um exercício." };

  for (const [i, it] of estado.itens.entries()) {
    for (const [chave, txt] of [["series", "as séries"], ["reps", "as repetições"], ["descanso", "o descanso"]]) {
      if (!String(it[chave] ?? "").trim()) {
        const input = $(`${chave}-${it.uid}`);
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return { erro: `Exercício ${i + 1} (${it.nome}): informe ${txt}.` };
      }
    }
  }

  return {
    dados: {
      nome,
      aluno: $("aluno").value.trim(),
      observacoes: $("observacoes").value.trim(),
      esquemaBase: $("esquema").value || null,
      itens: estado.itens.map(it => ({
        exercicioId: it.exercicioId,
        series: String(it.series).trim(),
        reps: String(it.reps).trim(),
        descanso: String(it.descanso).trim(),
        observacao: String(it.observacao ?? "").trim()
      }))
    }
  };
}

function modoEdicao() {
  document.title = "Editar treino - SENKY Professor";
  $("titulo").textContent = "Editar treino";
  $("subtitulo").textContent = "As alterações aparecem no mesmo link que o aluno já recebeu.";
  $("salvar").textContent = "Salvar alterações";
}

function mostrarResultado(novo) {
  const aluno = $("aluno").value.trim().replace(/\s+/g, " ");
  const dados = { nome: $("nome").value.trim(), aluno, token: estado.token };
  const link = linkDoTreino(estado.token);
  const comAluno = !!estado.alunoToken;
  $("link-gerado").value = link;
  $("whatsapp").href = linkWhatsApp(dados);
  $("ver-aluno").href = link;
  $("ver-aluno").textContent = comAluno ? "Ver este treino" : "Ver como o aluno";
  // Com aluno, o que se envia é o link do aluno; o do treino fica só para copiar
  $("whatsapp").hidden = comAluno;
  $("compartilhar").hidden = comAluno || !podeCompartilhar();
  $("bloco-aluno").hidden = !comAluno;
  if (comAluno) {
    const linkAluno = linkDoAluno(estado.alunoToken);
    $("link-aluno").value = linkAluno;
    $("whatsapp-aluno").href = linkWhatsAppAluno({ aluno, token: estado.alunoToken });
    $("ver-lista").href = linkAluno;
    $("rotulo-aluno").textContent = `Link de ${aluno} (todos os treinos)`;
  }
  $("resultado-titulo").textContent = novo ? "Link pronto" : "Alterações salvas";
  $("resultado-texto").textContent = comAluno
    ? `O treino já aparece no link de ${aluno}. Se ${aluno.split(" ")[0]} já tem esse link, não precisa enviar nada; se ainda não tem, envie agora.`
    : novo
      ? "Envie para o aluno. Ele abre no celular, sem precisar de cadastro."
      : "O aluno vê as mudanças no mesmo link. Se ainda não enviou, envie agora.";
  aviso($("status-link"), "");
  $("resultado").hidden = false;
  $("resultado").scrollIntoView({ behavior: reduzMovimento() ? "auto" : "smooth", block: "start" });
  $("resultado-titulo").focus({ preventScroll: true });
}

$("copiar").addEventListener("click", async () => {
  const ok = await copiarTexto($("link-gerado").value);
  if (ok) aviso($("status-link"), "Link copiado.", "ok");
  else { $("link-gerado").select(); aviso($("status-link"), "Selecionei o link. Copie com Ctrl+C ou segurando o dedo sobre ele.", "erro"); }
});
$("compartilhar").addEventListener("click", () => compartilhar({ nome: $("nome").value.trim(), token: estado.token }));
$("link-gerado").addEventListener("focus", e => e.target.select());
$("link-aluno").addEventListener("focus", e => e.target.select());
$("copiar-aluno").addEventListener("click", async () => {
  const ok = await copiarTexto($("link-aluno").value);
  if (ok) aviso($("status-link"), "Link do aluno copiado.", "ok");
  else { $("link-aluno").select(); aviso($("status-link"), "Selecionei o link. Copie com Ctrl+C ou segurando o dedo sobre ele.", "erro"); }
});

$("form-treino").addEventListener("submit", async e => {
  e.preventDefault();
  const v = validar();
  if (v.erro) { aviso(status, v.erro, "erro"); return; }

  const botao = $("salvar");
  botao.disabled = true;
  aviso(status, "Salvando…");
  try {
    const editando = !!estado.id;
    const r = editando
      ? await enviarJson("PUT", `/api/professor/treinos/${estado.id}`, v.dados)
      : await post("/api/professor/treinos", v.dados);
    if (!r.ok) {
      aviso(status, (r.corpo && r.corpo.erro) || "Não foi possível salvar o treino.", "erro");
      return;
    }
    estado.id = r.corpo.id;
    estado.token = r.corpo.token;
    estado.alunoToken = r.corpo.alunoToken || null;
    estado.sujo = false;
    if (!editando) {
      // Daqui em diante, salvar de novo edita este treino em vez de criar outro
      history.replaceState(null, "", "/professor/montar?id=" + encodeURIComponent(estado.id));
      modoEdicao();
    }
    aviso(status, editando ? "Alterações salvas." : "Treino salvo.", "ok");
    mostrarResultado(!editando);
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Sem conexão com o servidor. Tente novamente.", "erro");
  } finally {
    botao.disabled = estado.itens.length === 0;
  }
});

// ---------- Carga inicial ----------

(async function carregar() {
  aviso(status, "Carregando exercícios…");
  const id = Number(params.get("id")) || null;

  try {
    const [esq, bib, tr, alunos] = await Promise.all([
      api("/api/esquemas"),
      api("/api/professor/exercicios"),
      id ? api(`/api/professor/treinos/${id}`) : Promise.resolve(null),
      api("/api/professor/alunos").catch(() => null)
    ]);
    if (!esq.ok || !bib.ok) throw new Error("base");

    // Sugere os alunos que já existem, para o nome sair igual e o treino entrar no mesmo link
    if (alunos && alunos.ok && Array.isArray(alunos.corpo)) {
      $("alunos-lista").replaceChildren(...alunos.corpo.map(a => {
        const o = document.createElement("option");
        o.value = a.nome;
        return o;
      }));
    }

    // Esquemas: os valores vêm do banco (podem ser número ou texto); aqui viram texto editável
    const sel = $("esquema");
    opcao(sel, "", "Nenhum (preencher manualmente)");
    esq.corpo.forEach(x => {
      estado.esquemas[x.chave] = { series: String(x.series ?? ""), reps: String(x.reps ?? ""), descanso: String(x.descanso ?? "") };
      opcao(sel, x.chave, `${infoObjetivo(x.chave).nome} (${x.series} × ${x.reps}, ${x.descanso})`);
    });
    sel.value = estado.esquemas.hipertrofia ? "hipertrofia" : (esq.corpo[0] ? esq.corpo[0].chave : "");

    estado.biblioteca = bib.corpo;
    preencherFiltros();
    preencherMusculos();

    if (id) {
      if (!tr || !tr.ok) {
        aviso(status, "Treino não encontrado. Você pode montar um novo abaixo.", "erro");
        history.replaceState(null, "", "/professor/montar");
      } else {
        const t = tr.corpo;
        estado.id = t.id;
        estado.token = t.token;
        estado.alunoToken = t.alunoToken || null;
        $("nome").value = t.nome;
        $("aluno").value = t.aluno || "";
        $("observacoes").value = t.observacoes || "";
        sel.value = t.esquemaBase && estado.esquemas[t.esquemaBase] ? t.esquemaBase : "";
        estado.itens = t.itens.map(x => ({ uid: proximoUid++, ...x, observacao: x.observacao || "" }));
        modoEdicao();
        if (!t.ativo) aviso(status, "Este treino está com o link desativado. Ative no painel para o aluno voltar a abrir.", "erro");
        else aviso(status, "");
      }
    } else {
      aviso(status, "");
    }

    atualizarCor();
    renderBiblioteca();
    renderItens();
    if (!id) $("nome").focus();
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Não foi possível carregar os exercícios. Recarregue a página.", "erro");
  }
})();
