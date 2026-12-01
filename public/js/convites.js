// Tela do administrador: gera, lista e revoga convites de professor
const SITUACAO = { pendente: "Pendente", usado: "Usado", expirado: "Expirado", revogado: "Revogado" };

const dataHora = iso => {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

// O código vai depois do # para nunca chegar ao servidor nem aos logs
const linkConvite = (codigo, email) =>
  `${location.origin}/professor/login#convite=${encodeURIComponent(codigo)}&email=${encodeURIComponent(email)}`;

async function copiar(texto) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(texto); return true; }
  } catch (_) { /* tenta o método antigo */ }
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

let atual = null; // último convite gerado { codigo, email, link }

function mostrarGerado(c) {
  atual = { codigo: c.codigo, email: c.email, link: linkConvite(c.codigo, c.email) };
  $("g-email").textContent = c.email;
  $("g-codigo").textContent = c.codigo;
  $("g-expira").textContent = dataHora(c.expiraEm);
  const texto = `Olá! Seu convite de professor no SENKY: ${atual.link}\n` +
    `Crie a conta com o e-mail ${c.email}. O convite vale uma vez, até ${dataHora(c.expiraEm)}.`;
  $("whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(texto);
  aviso($("status-copia"), "");
  $("gerado").hidden = false;
}

$("copiar-link").addEventListener("click", async () => {
  if (!atual) return;
  aviso($("status-copia"), (await copiar(atual.link)) ? "Link copiado." : "Não deu para copiar. Selecione o código.", "ok");
});
$("copiar-codigo").addEventListener("click", async () => {
  if (!atual) return;
  aviso($("status-copia"), (await copiar(atual.codigo)) ? "Código copiado." : "Não deu para copiar. Selecione o código.", "ok");
});

function itemConvite(c) {
  const li = document.createElement("li");
  const info = document.createElement("div");
  info.className = "info";
  const email = document.createElement("strong");
  email.textContent = c.email;
  const sit = document.createElement("span");
  sit.className = "situacao " + c.situacao;
  sit.textContent = SITUACAO[c.situacao] || c.situacao;
  const detalhe = document.createElement("span");
  detalhe.textContent =
    c.situacao === "usado" ? `Conta criada em ${dataHora(c.usadoEm)}${c.professor ? " por " + c.professor : ""}` :
    c.situacao === "pendente" ? `Vale até ${dataHora(c.expiraEm)}` :
    c.situacao === "expirado" ? `Venceu em ${dataHora(c.expiraEm)}` :
    `Gerado em ${dataHora(c.criadoEm)}`;
  info.append(email, sit, detalhe);
  li.append(info);

  if (c.situacao === "pendente") {
    const revogar = document.createElement("button");
    revogar.type = "button";
    revogar.className = "btn ghost mini";
    revogar.textContent = "Revogar";
    revogar.setAttribute("aria-label", "Revogar convite de " + c.email);
    revogar.addEventListener("click", async () => {
      revogar.disabled = true;
      const r = await api("/api/admin/convites/" + encodeURIComponent(c.id), { method: "DELETE" });
      if (!r.ok) aviso($("status"), (r.corpo && r.corpo.erro) || "Não foi possível revogar.", "erro");
      if (atual && atual.email === c.email) $("gerado").hidden = true;
      carregar();
    });
    li.append(revogar);
  }
  return li;
}

async function carregar() {
  try {
    const r = await api("/api/admin/convites");
    if (!r.ok) throw new Error("lista");
    $("lista").replaceChildren(...r.corpo.map(itemConvite));
    $("vazio").hidden = r.corpo.length > 0;
  } catch (err) {
    if (err.message !== "sessao") aviso($("status"), "Não foi possível carregar os convites. Recarregue a página.", "erro");
  }
}

$("form-convite").addEventListener("submit", async e => {
  e.preventDefault();
  const status = $("status");
  const email = $("email").value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    $("email").setAttribute("aria-invalid", "true");
    return aviso(status, "Informe o e-mail do professor.", "erro");
  }
  $("email").removeAttribute("aria-invalid");
  const botao = $("gerar");
  botao.disabled = true;
  aviso(status, "Gerando…");
  try {
    const r = await post("/api/admin/convites", { email, dias: Number($("dias").value) });
    if (r.ok) {
      aviso(status, "Convite gerado. Envie o link ao professor.", "ok");
      mostrarGerado(r.corpo);
      $("email").value = "";
      carregar();
    } else {
      aviso(status, (r.corpo && r.corpo.erro) || "Não foi possível gerar o convite.", "erro");
    }
  } catch (err) {
    if (err.message !== "sessao") aviso(status, "Sem conexão com o servidor. Tente novamente.", "erro");
  }
  botao.disabled = false;
});

carregar();
