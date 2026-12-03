// Ilustração anatômica do corpo (frente e costas) na etapa de músculos.
// Usa a biblioteca body-muscles (Apache-2.0, vendorada em js/vendor), tematizada no ciano
// pelo CSS. Mantém a lógica de seleção, clique, hover, legenda e acessibilidade.

// Músculo do banco (grupo|nome sem acento) -> vista, ids da body-muscles (sem o sufixo de lado) e texto
const MUSC = {
  "costas|grande dorsal": { vista: "costas", ids: ["lats-upper", "lats-mid", "lats-lower"],
    desc: "Músculo largo das laterais das costas, do sovaco à cintura. Dá o formato em V; trabalha nas puxadas e remadas." },
  "costas|trapezio": { vista: "costas", ids: ["traps-upper", "traps-mid", "traps-lower"],
    desc: "Vai do pescoço ao meio das costas, pelo topo dos ombros. Sobe e aproxima os ombros, como nos encolhimentos." },
  "costas|romboides": { vista: "costas", ids: ["traps-mid"],
    desc: "Ficam entre as escápulas, sob o trapézio. Puxam as escápulas uma contra a outra, como nas remadas." },
  "costas|lombar": { vista: "costas", ids: ["lower-back-erectors", "lower-back-ql"],
    desc: "Parte de baixo das costas, ao lado da coluna. Mantém o tronco firme e ereto." },
  "peito|peitoral superior": { vista: "frente", ids: ["chest-upper"],
    desc: "Parte de cima do peito, perto da clavícula. Trabalha no supino inclinado." },
  "peito|peitoral medio": { vista: "frente", ids: ["chest-lower"],
    desc: "Região central do peito. Trabalha no supino reto e nos crucifixos." },
  "peito|peitoral inferior": { vista: "frente", ids: ["chest-lower"],
    desc: "Parte de baixo do peito. Trabalha no supino declinado e nas paralelas." },
  "ombro|deltoide anterior": { vista: "frente", ids: ["shoulder-front"],
    desc: "Frente do ombro. Trabalha nos desenvolvimentos e nas elevações frontais." },
  "ombro|deltoide lateral": { vista: "frente", ids: ["shoulder-side"],
    desc: "Lateral do ombro, responsável pela largura. Trabalha nas elevações laterais." },
  "ombro|deltoide posterior": { vista: "costas", ids: ["deltoid-rear"],
    desc: "Parte de trás do ombro. Trabalha no crucifixo inverso e nas remadas altas." },
  "pernas|quadriceps": { vista: "frente", ids: ["quads"],
    desc: "Frente da coxa. Estende o joelho; trabalha no agachamento, leg press e cadeira extensora." },
  "pernas|posteriores de coxa": { vista: "costas", ids: ["hamstrings-medial", "hamstrings-lateral"],
    desc: "Parte de trás da coxa. Dobra o joelho; trabalha na mesa flexora e no stiff." },
  "pernas|gluteos": { vista: "costas", ids: ["gluteus-maximus", "gluteus-medius"],
    desc: "Músculos do bumbum. Estendem o quadril; trabalham no agachamento e na elevação pélvica." },
  "pernas|panturrilhas": { vista: "costas", ids: ["calves-gastroc-medial", "calves-gastroc-lateral", "calves-soleus"],
    desc: "Parte de trás da perna, abaixo do joelho. Levantam o calcanhar, como nas elevações de panturrilha." },
  "pernas|adutores": { vista: "frente", ids: ["adductors"],
    desc: "Parte interna da coxa. Fecham as pernas; trabalham na cadeira adutora e no agachamento sumô." },
  "pernas|abdutores": { vista: "costas", ids: ["gluteus-medius"],
    desc: "Lateral do quadril, por fora da coxa. Abrem as pernas; trabalham na cadeira abdutora e na abdução com elástico." },
  "biceps|biceps braquial": { vista: "frente", ids: ["biceps"],
    desc: "Frente do braço. Dobra o cotovelo; trabalha em todas as roscas." },
  "biceps|braquial e braquiorradial": { vista: "frente", ids: ["forearm"],
    desc: "Fica no antebraço e sob o bíceps. Ajuda a dobrar o cotovelo, principalmente na rosca martelo." },
  "triceps|cabeca longa": { vista: "costas", ids: ["triceps-long"],
    desc: "Parte de trás do braço, do lado de dentro. Trabalha no tríceps francês e no tríceps testa." },
  "triceps|cabeca lateral e medial": { vista: "costas", ids: ["triceps-lateral"],
    desc: "Parte de trás do braço, do lado de fora e do meio. Trabalha no tríceps na polia e nas extensões." },
  "antebraco|flexores do antebraco": { vista: "frente", ids: ["forearm-flexors"],
    desc: "Parte interna do antebraço. Fecha a mão e dobra o punho; trabalha na rosca de punho e na pegada." },
  "antebraco|extensores do antebraco": { vista: "frente", ids: ["forearm-extensors"],
    desc: "Parte externa do antebraço. Abre a mão e estende o punho; trabalha na rosca de punho inversa." },
  "abdomen|reto abdominal superior": { vista: "frente", ids: ["abs-upper"],
    desc: "Parte de cima do abdômen. Trabalha nos abdominais de tronco, como o crunch." },
  "abdomen|reto abdominal inferior": { vista: "frente", ids: ["abs-lower"],
    desc: "Parte de baixo do abdômen. Trabalha na elevação de pernas e no abdominal infra." },
  "abdomen|obliquos": { vista: "frente", ids: ["obliques"],
    desc: "Laterais da barriga. Giram e inclinam o tronco; trabalham na prancha lateral e nas rotações." }
};

const DESC_TODOS = "Treina o grupamento inteiro, com todos os músculos destacados no desenho.";
const TEXTO_PADRAO = "Passe o mouse ou toque em um músculo para ver onde ele fica no corpo.";
const semAcento = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const comLados = id => [id + "-left", id + "-right"];

// Monta o painel do corpo de um grupamento e liga os cartões de músculo a ele.
// itens: [{ nome, input, label }]; todos: { input, label }. Devolve null se nada mapear (ou sem a lib).
function montarPainelCorpo(grupo, itens, todos) {
  if (typeof BodyMuscles === "undefined") return null;
  const { BodyChart, ViewSide } = BodyMuscles;

  const info = itens.map(it => {
    const m = MUSC[grupo + "|" + semAcento(it.nome)];
    return m ? { ...it, vista: m.vista, ids: m.ids.flatMap(comLados), desc: m.desc } : null;
  }).filter(Boolean);
  if (!info.length) return null;

  const vistas = ["frente", "costas"].filter(v => info.some(i => i.vista === v));
  const itemTodos = { nome: "Todos", input: todos.input, label: todos.label,
    ids: info.flatMap(i => i.ids), desc: DESC_TODOS };

  // id da body-muscles -> primeiro cartão que o contém (para clique e hover no desenho)
  const dono = {};
  info.forEach(i => i.ids.forEach(id => { if (!(id in dono)) dono[id] = i; }));

  const painel = document.createElement("div");
  painel.className = "corpo-painel";
  const figuras = document.createElement("div");
  figuras.className = "corpo-figuras" + (vistas.length === 1 ? " uma" : "");
  painel.append(figuras);

  const legenda = document.createElement("div");
  legenda.className = "corpo-legenda";
  legenda.setAttribute("aria-hidden", "true");   // a descrição acessível fica dentro de cada cartão
  const titulo = document.createElement("strong");
  const texto = document.createElement("p");
  legenda.append(titulo, texto);
  painel.append(legenda);

  let preview = [];   // ids em destaque temporário (hover no cartão)
  let ultimo = null;  // último músculo marcado (volta a aparecer na legenda ao sair do hover)
  const mostrar = it => { titulo.textContent = it ? it.nome : ""; texto.textContent = it ? it.desc : TEXTO_PADRAO; };

  const graficos = [];
  const estado = () => {
    const marcados = todos.input.checked ? info : info.filter(i => i.input.checked);
    const sel = new Set(preview);
    marcados.forEach(i => i.ids.forEach(id => sel.add(id)));
    const st = {};
    sel.forEach(id => { st[id] = { intensity: 0, selected: true }; });
    return st;
  };
  const atualizar = () => { const st = estado(); graficos.forEach(c => c.update({ bodyState: st })); };

  vistas.forEach(v => {
    const fig = document.createElement("figure");
    fig.className = "corpo-fig";
    const alvo = document.createElement("div");
    const legendaFig = document.createElement("figcaption");
    legendaFig.textContent = v === "frente" ? "Frente" : "Costas";
    fig.append(alvo, legendaFig);
    figuras.append(fig);

    const chart = new BodyChart(alvo, {
      view: v === "frente" ? ViewSide.FRONT : ViewSide.BACK,
      bodyState: {},
      enableTransitions: true,
      showViewLabel: false,
      ariaLabel: v === "frente" ? "Corpo de frente" : "Corpo de costas",
      onMuscleClick: id => {
        const it = dono[id];
        if (!it) return;
        it.input.checked = !it.input.checked;
        it.input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      onMuscleHover: id => {
        const it = dono[id];
        mostrar(it || ultimo);
      }
    });
    graficos.push(chart);
  });

  [itemTodos, ...info].forEach(it => {
    const entrar = () => { preview = it.ids; atualizar(); mostrar(it); };
    const sair = () => { preview = []; atualizar(); mostrar(ultimo); };
    it.label.addEventListener("mouseenter", entrar);
    it.label.addEventListener("mouseleave", sair);
    it.input.addEventListener("focus", entrar);
    it.input.addEventListener("blur", sair);
    it.input.addEventListener("change", () => { ultimo = it; preview = []; atualizar(); mostrar(it); });

    if (it.desc) {
      const oculto = document.createElement("span");
      oculto.className = "sr-only";
      oculto.textContent = ". " + it.desc;
      it.label.querySelector(".face").append(oculto);
    }
  });

  mostrar(null);
  atualizar();
  return painel;
}

// Corpo de um único exercício (só leitura), para o player de treino: acende o músculo trabalhado.
// Devolve um <figure> ou null (sem a lib, ou o músculo não mapeado).
function corpoDoExercicio(grupo, musculo) {
  if (typeof BodyMuscles === "undefined") return null;
  const { BodyChart, ViewSide } = BodyMuscles;
  const m = MUSC[semAcento(grupo || "") + "|" + semAcento(musculo || "")];
  if (!m) return null;

  const fig = document.createElement("figure");
  fig.className = "corpo-fig corpo-ex";
  const alvo = document.createElement("div");
  const cap = document.createElement("figcaption");
  cap.textContent = m.vista === "frente" ? "Frente" : "Costas";
  fig.append(alvo, cap);

  const st = {};
  m.ids.flatMap(comLados).forEach(id => { st[id] = { intensity: 0, selected: true }; });
  new BodyChart(alvo, {
    view: m.vista === "frente" ? ViewSide.FRONT : ViewSide.BACK,
    bodyState: st,
    enableTransitions: true,
    showViewLabel: false,
    ariaLabel: "Músculo trabalhado: " + (musculo || grupo)
  });
  return fig;
}
