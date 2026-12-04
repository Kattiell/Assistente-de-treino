// Link do aluno: /a/<token>. Lista os treinos que o professor montou para ele (A, B, C...);
// cada um abre a tela de treino de sempre (/t/<token do treino>). Sem login; somente leitura.
const token = decodeURIComponent(location.pathname.split("/")[2] || "");
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

function indisponivel(titulo, texto) {
  $("carregando").hidden = true;
  if (titulo) $("indisp-titulo").textContent = titulo;
  if (texto) $("indisp-texto").textContent = texto;
  $("indisponivel").hidden = false;
  document.title = "Link indisponível - SENKY";
}

// "Treino A - Peito" -> "A". Sem letra no nome, usa a posição na lista.
function letraDo(nome, i) {
  const m = /^\s*treino\s+([a-z0-9]{1,2})\b/i.exec(nome);
  return m ? m[1].toUpperCase() : (LETRAS[i] || String(i + 1));
}

// Mesmo progresso que a tela do treino guarda neste aparelho (treino-publico.js)
function situacao(t) {
  try {
    const p = JSON.parse(localStorage.getItem("senky:treino:" + t.token) || "null");
    if (!p || p.v !== String(t.atualizado) || Date.now() - p.em > 12 * 60 * 60 * 1000) return null;
    if (p.feitos >= t.exercicios) return { classe: "feito", texto: "Concluído hoje" };
    if (p.feitos > 0) return { classe: "andamento", texto: `Em andamento: ${p.feitos} de ${t.exercicios}` };
  } catch (_) {}
  return null;
}

function cartao(t, i) {
  const li = el("li");
  const a = el("a", "opcao");
  a.href = "/t/" + encodeURIComponent(t.token);
  if (t.esquemaBase) {
    const info = infoObjetivo(t.esquemaBase);
    a.style.setProperty("--accent", info.cor);
    a.style.setProperty("--accent-rgb", info.rgb);
  }

  const letra = el("span", "letra", letraDo(t.nome, i));
  letra.setAttribute("aria-hidden", "true");

  const corpo = el("span", "opcao-corpo");
  corpo.append(el("strong", null, t.nome));
  if (Array.isArray(t.grupos) && t.grupos.length) corpo.append(el("span", "grupos", t.grupos.join(" · ")));
  const qtd = t.exercicios === 1 ? "1 exercício" : `${t.exercicios} exercícios`;
  const s = situacao(t);
  const meta = el("span", "meta", qtd);
  if (s) meta.append(" ", el("span", "selo-sit " + s.classe, s.texto));
  corpo.append(meta);

  const seta = el("span", "seta", "→");
  seta.setAttribute("aria-hidden", "true");

  a.append(letra, corpo, seta);
  li.append(a);
  return li;
}

(async function carregar() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { indisponivel(); return; }

  let r;
  try {
    r = await api("/api/publico/alunos/" + encodeURIComponent(token), { semRedirect: true });
  } catch (_) {
    indisponivel("Sem conexão", "Não foi possível carregar seus treinos. Confira a internet e abra o link de novo.");
    return;
  }
  if (r.status === 429) {
    indisponivel("Muitas tentativas", "Aguarde alguns minutos e abra o link de novo.");
    return;
  }
  if (!r.ok || !r.corpo || !Array.isArray(r.corpo.treinos)) { indisponivel(); return; }

  const d = r.corpo;
  const primeiro = String(d.aluno || "").split(" ")[0];
  document.title = primeiro ? `Treinos de ${primeiro} - SENKY` : "Seus treinos - SENKY";
  $("a-professor").textContent = `Treinos montados por ${d.professor}`;
  if (primeiro) $("a-titulo").textContent = `Olá, ${primeiro}`;

  $("carregando").hidden = true;
  $("intro").hidden = false;
  if (!d.treinos.length) { $("sem-treinos").hidden = false; return; }

  $("treinos").replaceChildren(...d.treinos.map(cartao));
  $("treinos").hidden = false;
})();

// Ao voltar de um treino pelo botão do navegador, atualiza o "concluído" / "em andamento"
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
