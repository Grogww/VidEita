const normalizarEmail = (email) => String(email || '').trim().toLowerCase();

const obterCategoriasPermitidas = (user) => {
  if (!user || user.role !== 'orgao') return null;
  if (!Array.isArray(user.categorias_permitidas)) return [];
  return user.categorias_permitidas;
};

// Constrói o filtro `where` seguro para consultas de ocorrências conforme o papel do usuário.
const construirFiltroOcorrencias = (user, { status, categoria } = {}) => {
  const where = {};
  if (status) where.status = status;

  if (user?.role === 'admin') {
    if (categoria) where.categoria = categoria;
    return { vazio: false, where };
  }

  if (user?.role === 'orgao') {
    const permitidas = obterCategoriasPermitidas(user);
    if (!permitidas.length) {
      return { vazio: true, where: { ...where, categoria: [] } };
    }

    if (categoria) {
      if (!permitidas.includes(categoria)) {
        return { vazio: true, where: { ...where, categoria: [] } };
      }
      where.categoria = categoria;
      return { vazio: false, where };
    }

    where.categoria = permitidas;
    return { vazio: false, where };
  }

  // Cidadão comum vê apenas suas próprias ocorrências
  if (categoria) where.categoria = categoria;
  where.user_id = user?.id;
  return { vazio: false, where };
};

const podeVisualizarOcorrencia = (user, report) => {
  if (!user || !report) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'orgao') {
    const permitidas = obterCategoriasPermitidas(user);
    return permitidas.includes(report.categoria);
  }
  return report.user_id === user.id;
};

const podeAtualizarStatusOcorrencia = (user, report) => {
  if (!user || !report) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'orgao') {
    const permitidas = obterCategoriasPermitidas(user);
    return permitidas.includes(report.categoria);
  }
  return false;
};

module.exports = {
  normalizarEmail,
  obterCategoriasPermitidas,
  construirFiltroOcorrencias,
  podeVisualizarOcorrencia,
  podeAtualizarStatusOcorrencia,
};
