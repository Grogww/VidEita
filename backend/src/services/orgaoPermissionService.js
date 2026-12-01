const Orgao = require('../models/Orgao');
const User = require('../models/User');

const normalizarEmail = (email) => String(email || '').trim().toLowerCase();

const extrairDominio = (email) => {
  const norm = normalizarEmail(email);
  const idx = norm.lastIndexOf('@');
  if (idx < 0 || idx === norm.length - 1) return null;
  return norm.slice(idx);
};

// Função pura para avaliar correspondência entre um e-mail e uma regra ({ tipo, padrao }).
const correspondeRegraEmail = (email, regra) => {
  const emailNorm = normalizarEmail(email);
  const padraoNorm = String(regra?.padrao || '').trim().toLowerCase();
  if (!emailNorm || !padraoNorm) return false;

  if (regra.tipo === 'email') {
    return emailNorm === padraoNorm;
  }

  if (regra.tipo === 'dominio') {
    const dominio = extrairDominio(emailNorm);
    if (!dominio) return false;
    const padraoComArroba = padraoNorm.startsWith('@') ? padraoNorm : `@${padraoNorm}`;
    return dominio === padraoComArroba;
  }

  return false;
};

// Regras de e-mail exato têm precedência sobre regras de domínio.
const selecionarRegraParaEmail = (email, regras = []) => {
  const ativas = regras.filter((r) => r && (r.ativo === undefined || Boolean(r.ativo)));
  const exata = ativas.find((r) => r.tipo === 'email' && correspondeRegraEmail(email, r));
  if (exata) return exata;
  return ativas.find((r) => r.tipo === 'dominio' && correspondeRegraEmail(email, r)) || null;
};

const isEmailAdmin = (email, adminEmail = process.env.ADMIN_EMAIL) => {
  const norm = normalizarEmail(email);
  const adminNorm = normalizarEmail(adminEmail);
  return Boolean(norm && adminNorm && norm === adminNorm);
};

const resolverCategorizacaoPorEmail = async (
  email,
  { roleAtual = 'user', adminEmail = process.env.ADMIN_EMAIL } = {}
) => {
  if (roleAtual === 'admin' || isEmailAdmin(email, adminEmail)) {
    return {
      role: 'admin',
      orgao_id: null,
      orgao: null,
      categorias_permitidas: null,
    };
  }

  const orgao = await Orgao.findByEmail(email);
  if (orgao) {
    return {
      role: 'orgao',
      orgao_id: Number(orgao.id),
      orgao: {
        id: Number(orgao.id),
        nome: orgao.nome,
        sigla: orgao.sigla,
        email_contato: orgao.email_contato || null,
      },
      categorias_permitidas: Array.isArray(orgao.categorias) ? orgao.categorias : [],
    };
  }

  return {
    role: 'user',
    orgao_id: null,
    orgao: null,
    categorias_permitidas: null,
  };
};

// Atualiza a categorização de um usuário já existente caso seu e-mail tenha sido
// associado (ou desassociado) a um órgão público. Administradores nunca são rebaixados.
const sincronizarUsuario = async (user, { adminEmail = process.env.ADMIN_EMAIL } = {}) => {
  if (!user) return null;
  if (user.role === 'admin') return user;

  const esperado = await resolverCategorizacaoPorEmail(user.email, {
    roleAtual: user.role,
    adminEmail,
  });

  const orgaoAtual = user.orgao_id ? Number(user.orgao_id) : null;
  const orgaoEsperado = esperado.orgao_id ? Number(esperado.orgao_id) : null;

  if (user.role !== esperado.role || orgaoAtual !== orgaoEsperado) {
    return User.updateCategorizacao(user.id, {
      role: esperado.role,
      orgao_id: orgaoEsperado,
    });
  }

  return user;
};

const sincronizarTodosUsuarios = async ({ adminEmail = process.env.ADMIN_EMAIL } = {}) => {
  const usuarios = await User.findAll();
  const resumo = { verificados: 0, atualizados: 0, orgaos: 0, cidadaos: 0, admins: 0 };

  for (const user of usuarios) {
    resumo.verificados += 1;
    if (user.role === 'admin') {
      resumo.admins += 1;
      continue;
    }

    const antesRole = user.role;
    const antesOrgao = user.orgao_id ? Number(user.orgao_id) : null;
    const atualizado = await sincronizarUsuario(user, { adminEmail });
    const depoisOrgao = atualizado.orgao_id ? Number(atualizado.orgao_id) : null;

    if (antesRole !== atualizado.role || antesOrgao !== depoisOrgao) {
      resumo.atualizados += 1;
    }

    if (atualizado.role === 'orgao') resumo.orgaos += 1;
    else if (atualizado.role === 'admin') resumo.admins += 1;
    else resumo.cidadaos += 1;
  }

  return resumo;
};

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
  extrairDominio,
  correspondeRegraEmail,
  selecionarRegraParaEmail,
  isEmailAdmin,
  resolverCategorizacaoPorEmail,
  sincronizarUsuario,
  sincronizarTodosUsuarios,
  obterCategoriasPermitidas,
  construirFiltroOcorrencias,
  podeVisualizarOcorrencia,
  podeAtualizarStatusOcorrencia,
};
