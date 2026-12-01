const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const Orgao = require('../src/models/Orgao');
const User = require('../src/models/User');
const { CATEGORIAS } = require('../src/services/ai/analysisPrompt');
const {
  DEFAULT_ORGAO_CATEGORIAS,
  carregarRegrasExtrasEnv,
  normalizarPadraoRegra,
} = require('../src/config/orgaoEmailConfig');
const {
  normalizarEmail,
  extrairDominio,
  correspondeRegraEmail,
  selecionarRegraParaEmail,
  resolverCategorizacaoPorEmail,
  sincronizarUsuario,
  construirFiltroOcorrencias,
  podeVisualizarOcorrencia,
  podeAtualizarStatusOcorrencia,
} = require('../src/services/orgaoPermissionService');

afterEach(() => {
  mock.restoreAll();
});

test('configuração padrão cobre todas as categorias existentes do sistema', () => {
  const cobertas = new Set(Object.values(DEFAULT_ORGAO_CATEGORIAS).flat());
  for (const cat of CATEGORIAS) {
    assert.ok(cobertas.has(cat), `Categoria '${cat}' deve estar vinculada a pelo menos um órgão`);
  }
});

test('carregarRegrasExtrasEnv normaliza regras válidas e ignora JSON inválido', () => {
  const validas = carregarRegrasExtrasEnv(JSON.stringify([
    { sigla: 'celesc', tipo: 'email', padrao: '  Plantao@CELESC.com.br ' },
    { sigla: 'visan', tipo: 'dominio', padrao: 'visan.sc.gov.br' },
    { sigla: '', padrao: 'invalido@teste.com' },
  ]));

  assert.equal(validas.length, 2);
  assert.deepEqual(validas[0], {
    sigla: 'CELESC',
    tipo: 'email',
    padrao: 'plantao@celesc.com.br',
    nomePadrao: 'Operador CELESC',
  });
  assert.deepEqual(validas[1], {
    sigla: 'VISAN',
    tipo: 'dominio',
    padrao: '@visan.sc.gov.br',
    nomePadrao: 'Operador VISAN',
  });

  assert.deepEqual(carregarRegrasExtrasEnv('json-quebrado'), []);
  assert.equal(normalizarPadraoRegra('dominio', 'CELESC.COM.BR'), '@celesc.com.br');
});

test('correspondência de regras prioriza e-mail específico sobre domínio', () => {
  assert.equal(normalizarEmail('  Energia@CELESC.com.br '), 'energia@celesc.com.br');
  assert.equal(extrairDominio('energia@celesc.com.br'), '@celesc.com.br');

  const regras = [
    { id: 1, tipo: 'dominio', padrao: '@orgao.gov.br', orgao_id: 10, ativo: 1 },
    { id: 2, tipo: 'email', padrao: 'saneamento@orgao.gov.br', orgao_id: 20, ativo: 1 },
  ];

  assert.equal(correspondeRegraEmail('SANEAMENTO@ORGAO.GOV.BR', regras[1]), true);
  assert.equal(correspondeRegraEmail('outro@orgao.gov.br', regras[0]), true);

  const selecionadaExata = selecionarRegraParaEmail('saneamento@orgao.gov.br', regras);
  assert.equal(selecionadaExata.orgao_id, 20);

  const selecionadaDominio = selecionarRegraParaEmail('equipe@orgao.gov.br', regras);
  assert.equal(selecionadaDominio.orgao_id, 10);

  assert.equal(selecionarRegraParaEmail('cidadao@gmail.com', regras), null);
});

test('resolverCategorizacaoPorEmail classifica órgãos, preserva admins e mantém cidadãos', async () => {
  mock.method(Orgao, 'findByEmail', async (email) => {
    if (email === 'energia@celesc.com.br') {
      return { id: 6, nome: 'CELESC', sigla: 'CELESC', categorias: ['iluminacao'] };
    }
    if (email === 'saneamento@visan.sc.gov.br') {
      return { id: 7, nome: 'VISAN', sigla: 'VISAN', categorias: ['esgoto'] };
    }
    return null;
  });

  const celesc = await resolverCategorizacaoPorEmail('energia@celesc.com.br', {
    adminEmail: 'admin@prefeitura.gov.br',
  });
  assert.equal(celesc.role, 'orgao');
  assert.equal(celesc.orgao_id, 6);
  assert.deepEqual(celesc.categorias_permitidas, ['iluminacao']);

  const visan = await resolverCategorizacaoPorEmail('saneamento@visan.sc.gov.br', {
    adminEmail: 'admin@prefeitura.gov.br',
  });
  assert.equal(visan.role, 'orgao');
  assert.equal(visan.orgao_id, 7);
  assert.deepEqual(visan.categorias_permitidas, ['esgoto']);

  const cidadao = await resolverCategorizacaoPorEmail('morador@gmail.com', {
    adminEmail: 'admin@prefeitura.gov.br',
  });
  assert.equal(cidadao.role, 'user');
  assert.equal(cidadao.orgao_id, null);

  const admin = await resolverCategorizacaoPorEmail('admin@prefeitura.gov.br', {
    adminEmail: 'admin@prefeitura.gov.br',
  });
  assert.equal(admin.role, 'admin');
  assert.equal(admin.orgao_id, null);

  // Admin existente nunca é rebaixado mesmo se o e-mail coincidir com um órgão
  const adminProtegido = await resolverCategorizacaoPorEmail('energia@celesc.com.br', {
    roleAtual: 'admin',
    adminEmail: 'admin@prefeitura.gov.br',
  });
  assert.equal(adminProtegido.role, 'admin');
  assert.equal(adminProtegido.orgao_id, null);
});

test('sincronizarUsuario atualiza usuário pré-existente quando e-mail corresponde a um órgão', async () => {
  let atualizacaoRecebida = null;

  mock.method(Orgao, 'findByEmail', async (email) => {
    if (email === 'energia@celesc.com.br') {
      return { id: 6, nome: 'CELESC', sigla: 'CELESC', categorias: ['iluminacao'] };
    }
    return null;
  });

  mock.method(User, 'updateCategorizacao', async (id, payload) => {
    atualizacaoRecebida = { id, ...payload };
    return {
      id,
      email: 'energia@celesc.com.br',
      ...payload,
      categorias_permitidas: ['iluminacao'],
    };
  });

  const atualizado = await sincronizarUsuario({
    id: 'user-antigo',
    email: 'energia@celesc.com.br',
    role: 'user',
    orgao_id: null,
  });

  assert.deepEqual(atualizacaoRecebida, { id: 'user-antigo', role: 'orgao', orgao_id: 6 });
  assert.equal(atualizado.role, 'orgao');
  assert.equal(atualizado.orgao_id, 6);
});

test('construirFiltroOcorrencias isola corretamente cada perfil de usuário', () => {
  const celesc = { id: 'u-celesc', role: 'orgao', categorias_permitidas: ['iluminacao'] };
  const siu = { id: 'u-siu', role: 'orgao', categorias_permitidas: ['buraco', 'calcada', 'iluminacao'] };
  const orgaoSemCat = { id: 'u-vazio', role: 'orgao', categorias_permitidas: [] };
  const cidadao = { id: 'u-cidadao', role: 'user' };
  const admin = { id: 'u-admin', role: 'admin' };

  assert.deepEqual(construirFiltroOcorrencias(celesc), {
    vazio: false,
    where: { categoria: ['iluminacao'] },
  });

  assert.deepEqual(construirFiltroOcorrencias(celesc, { categoria: 'iluminacao', status: 'pendente' }), {
    vazio: false,
    where: { status: 'pendente', categoria: 'iluminacao' },
  });

  assert.deepEqual(construirFiltroOcorrencias(celesc, { categoria: 'esgoto' }), {
    vazio: true,
    where: { categoria: [] },
  });

  assert.deepEqual(construirFiltroOcorrencias(siu, { categoria: 'buraco' }), {
    vazio: false,
    where: { categoria: 'buraco' },
  });

  assert.equal(construirFiltroOcorrencias(orgaoSemCat).vazio, true);

  assert.deepEqual(construirFiltroOcorrencias(cidadao, { categoria: 'esgoto' }), {
    vazio: false,
    where: { categoria: 'esgoto', user_id: 'u-cidadao' },
  });

  assert.deepEqual(construirFiltroOcorrencias(admin, { status: 'pendente' }), {
    vazio: false,
    where: { status: 'pendente' },
  });
});

test('podeVisualizarOcorrencia e podeAtualizarStatusOcorrencia aplicam isolamento por categoria', () => {
  const celesc = { id: 'u-celesc', role: 'orgao', categorias_permitidas: ['iluminacao'] };
  const visan = { id: 'u-visan', role: 'orgao', categorias_permitidas: ['esgoto'] };
  const cidadao = { id: 'u-cidadao', role: 'user' };
  const admin = { id: 'u-admin', role: 'admin' };

  const repEnergia = { id: 'r-1', categoria: 'iluminacao', user_id: 'u-cidadao' };
  const repEsgoto = { id: 'r-2', categoria: 'esgoto', user_id: 'u-outro' };

  assert.equal(podeVisualizarOcorrencia(celesc, repEnergia), true);
  assert.equal(podeVisualizarOcorrencia(celesc, repEsgoto), false);
  assert.equal(podeVisualizarOcorrencia(visan, repEsgoto), true);
  assert.equal(podeVisualizarOcorrencia(visan, repEnergia), false);

  assert.equal(podeVisualizarOcorrencia(cidadao, repEnergia), true);
  assert.equal(podeVisualizarOcorrencia(cidadao, repEsgoto), false);
  assert.equal(podeVisualizarOcorrencia(admin, repEsgoto), true);

  assert.equal(podeAtualizarStatusOcorrencia(celesc, repEnergia), true);
  assert.equal(podeAtualizarStatusOcorrencia(celesc, repEsgoto), false);
  assert.equal(podeAtualizarStatusOcorrencia(cidadao, repEnergia), false);
  assert.equal(podeAtualizarStatusOcorrencia(admin, repEsgoto), true);
});
