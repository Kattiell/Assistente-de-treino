const gruposNomes = {};   // chave -> nome, para a lista de cadastrados

function opcao(select, valor, texto) {
  const o = document.createElement("option");
  o.value = valor;
  o.textContent = texto;
  select.append(o);
}

async function carregarBase() {
  try {
    const [g, e] = await Promise.all([api("/api/grupamentos"), api("/api/esquemas")]);
    if (!g.ok || !e.ok) throw new Error("base");

    const sel = $("grupamento");
    sel.replaceChildren();
    opcao(sel, "", "Escolha o grupamento");
    g.corpo.forEach(x => { gruposNomes[x.chave] = x.nome; opcao(sel, x.chave, x.nome); });

    const area = $("esquemas");
    e.corpo.forEach(x => {
      const label = document.createElement("label");
      label.className = "opcao";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "esquema";
      input.value = x.chave;
      const texto = document.createElement("span");
      texto.textContent = infoObjetivo(x.chave).nome;
      label.append(input, texto);
      area.append(label);
    });

    $("salvar").disabled = false;
  } catch (err) {
    if (err.message !== "sessao") aviso($("status"), "Não foi possível carregar grupamentos e esquemas. Recarregue a página.", "erro");
  }
}

function avisoMusculos(texto) {
  const area = $("musculos");
  area.replaceChildren();
  const p = document.createElement("p");
  p.className = "vazio";
  p.textContent = texto;
  area.append(p);
}

async function carregarMusculos() {
  const area = $("musculos");
  const chave = $("grupamento").value;
  if (!chave) { avisoMusculos("Escolha o grupamento primeiro."); return; }

  avisoMusculos("Carregando músculos…");
  try {
    const r = await api("/api/musculos?grupos=" + encodeURIComponent(chave));
    if (!r.ok) { avisoMusculos("Não foi possível carregar os músculos deste grupamento."); return; }
    if (!r.corpo.length) { avisoMusculos("Este grupamento ainda não tem músculos específicos cadastrados."); return; }

    area.replaceChildren();
    r.corpo.forEach(m => {
      const label = document.createElement("label");
      label.className = "opcao";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "musculo";
      input.value = m.id;
      const texto = document.createElement("span");
      texto.textContent = m.nome;
      label.append(input, texto);
      area.append(label);
    });
  } catch (err) {
    if (err.message !== "sessao") avisoMusculos("Não foi possível carregar os músculos deste grupamento.");
  }
}

// Ids dos músculos marcados, na ordem da tela (o primeiro é o principal)
const musculosMarcados = () =>
  [...document.querySelectorAll('#musculos input[name="musculo"]:checked')];

function validar() {
  const nome = $("nome").value.trim().replace(/\s+/g, " ");
  const marcados = [...document.querySelectorAll('input[name="esquema"]:checked')].map(i => i.value);

  $("nome").removeAttribute("aria-invalid");
  $("grupamento").removeAttribute("aria-invalid");

  if (nome.length < 3 || nome.length > 100) {
    $("nome").setAttribute("aria-invalid", "true");
    $("nome").focus();
    return { erro: "Informe um nome com 3 a 100 caracteres." };
  }
  if (!$("grupamento").value) {
    $("grupamento").setAttribute("aria-invalid", "true");
    $("grupamento").focus();
    return { erro: "Escolha o grupamento." };
  }
  if (!marcados.length) return { erro: "Selecione ao menos um esquema." };

  const musculos = musculosMarcados();
  return {
    dados: {
      nome,
      grupamento: $("grupamento").value,
      musculoIds: musculos.map(i => Number(i.value)),
      esquemas: marcados
    }
  };
}

function itemVazio(texto) {
  const li = document.createElement("li");
  li.className = "vazio";
  li.textContent = texto;
  return li;
}

// Lista os exercícios já cadastrados no grupamento escolhido, cada um com o botão de excluir
async function carregarCadastrados(manterAviso) {
  const chave = $("grupamento").value;
  const lista = $("lista-recentes");
  if (!manterAviso) aviso($("status-lista"), "");
  if (!chave) { $("recentes").hidden = true; return; }

  $("titulo-cadastrados").textContent = "Exercícios cadastrados em " + (gruposNomes[chave] || chave);
  $("recentes").hidden = false;
  lista.replaceChildren(itemVazio("Carregando…"));
  try {
    const r = await api("/api/exercicios?grupamento=" + encodeURIComponent(chave));
    if (chave !== $("grupamento").value) return;   // trocou de grupamento no meio
    if (!r.ok) { lista.replaceChildren(itemVazio("Não foi possível carregar os exercícios.")); return; }
    if (!r.corpo.length) { lista.replaceChildren(itemVazio("Nenhum exercício neste grupamento ainda.")); return; }

    lista.replaceChildren(...r.corpo.map(ex => {
      const li = document.createElement("li");
      const info = document.createElement("div");
      info.className = "info";
      const nome = document.createElement("strong");
      nome.textContent = ex.nome;
      const detalhe = document.createElement("span");
      const partes = [];
      if (ex.musculos.length) partes.push(ex.musculos.join(", "));
      partes.push(ex.esquemas.map(e => infoObjetivo(e).nome).join(", "));
      detalhe.textContent = partes.join(" | ");
      info.append(nome, detalhe);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn ghost mini excluir";
      btn.textContent = "Excluir";
      btn.setAttribute("aria-label", `Excluir ${ex.nome}`);
      btn.addEventListener("click", () => excluir(ex, btn));

      li.append(info, btn);
      return li;
    }));
  } catch (err) {
    if (err.message !== "sessao") lista.replaceChildren(itemVazio("Sem conexão com o servidor."));
  }
}

async function excluir(ex, btn) {
  if (!confirm(`Excluir o exercício "${ex.nome}"?`)) return;
  const status = $("status-lista");
  btn.disabled = true;
  try {
    const r = await api("/api/exercicios/" + ex.id, { method: "DELETE" });
    if (r.ok || r.status === 404) {
      aviso(status, (r.ok && r.corpo && r.corpo.mensagem) || `Exercício "${ex.nome}" excluído.`, "ok");
      carregarCadastrados(true);
    } else {
      aviso(status, (r.corpo && r.corpo.erro) || "Não foi possível excluir o exercício.", "erro");
      btn.disabled = false;
    }
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Sem conexão com o servidor. Tente novamente.", "erro");
    btn.disabled = false;
  }
}

$("grupamento").addEventListener("change", () => { carregarMusculos(); carregarCadastrados(); });

$("form-ex").addEventListener("submit", async e => {
  e.preventDefault();
  const status = $("status");
  const v = validar();
  if (v.erro) { aviso(status, v.erro, "erro"); return; }

  $("salvar").disabled = true;
  aviso(status, "Salvando…");
  try {
    const r = await post("/api/exercicios", v.dados);
    if (r.ok) {
      aviso(status, `Exercício "${v.dados.nome}" cadastrado.`, "ok");
      carregarCadastrados();
      $("nome").value = "";   // mantém grupamento, músculo e esquemas para cadastrar o próximo
      $("nome").focus();
    } else {
      aviso(status, (r.corpo && r.corpo.erro) || "Não foi possível cadastrar o exercício.", "erro");
    }
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Sem conexão com o servidor. Tente novamente.", "erro");
  } finally {
    $("salvar").disabled = false;
  }
});

carregarBase();

// Ao voltar pelo botão do navegador, recarrega: sem sessão, o servidor manda para o login
addEventListener("pageshow", e => { if (e.persisted) window.location.reload(); });
