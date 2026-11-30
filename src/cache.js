// Cache curto em memória para dados que quase nunca mudam (esquemas, grupamentos).
// Cada instância tem o seu; depois de TTL milissegundos a próxima chamada busca de novo.
function emCache(ttl, buscar) {
  let valor;
  let validoAte = 0;
  let pendente = null;
  return async () => {
    if (Date.now() < validoAte) return valor;
    if (!pendente) {
      pendente = buscar()
        .then(v => { valor = v; validoAte = Date.now() + ttl; return v; })
        .finally(() => { pendente = null; });
    }
    return pendente;
  };
}

module.exports = { emCache };
