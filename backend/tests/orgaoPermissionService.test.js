const { test } = require('node:test');
const assert = require('node:assert/strict');

const { CATEGORIAS } = require('../src/services/ai/analysisPrompt');
const { DEFAULT_ORGAO_CATEGORIAS } = require('../src/config/orgaoConfig');
const {
  normalizarEmail,
  construirFiltroOcorrencias,
  podeVisualizarOcorrencia,
  podeAtualizarStatusOcorrencia,
} = require('../src/services/orgaoPermissionService');

test('configuração padrão cobre todas as categorias existentes do sistema', () => {
  const cobertas = new Set(Object.values(DEFAULT_ORGAO_CATEGORIAS).flat());
  for (const cat of CATEGORIAS) {
    assert.ok(cobertas.has(cat), `Categoria '${cat}' deve estar vinculada a pelo menos um órgão`);
  }
});

test('normalizarEmail remove espaços e padroniza minúsculas', () => {
  assert.equal(normalizarEmail('  Energia@CELESC.com.br '), 'energia@celesc.com.br');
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
