// Testes de integração HTTP cobrindo criação de contas de órgão e gestão de usuários pelo admin,
// isolamento de listagem/mapa/estatísticas, bloqueio de acesso cruzado por ID e não-regressão.
const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'segredo-teste-permissoes';
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../src/models/User');
const Orgao = require('../src/models/Orgao');
const Report = require('../src/models/Report');

const ORGAOS_DB = {
  6: { id: 6, nome: 'Centrais Elétricas de Santa Catarina', sigla: 'CELESC', email_contato: 'energia@celesc.com.br', categorias: ['iluminacao'] },
  7: { id: 7, nome: 'VISAN', sigla: 'VISAN', email_contato: 'saneamento@visan.sc.gov.br', categorias: ['esgoto'] },
  1: { id: 1, nome: 'Secretaria de Infraestrutura Urbana', sigla: 'SIU', email_contato: 'infraestrutura@videira.sc.gov.br', categorias: ['buraco', 'calcada', 'iluminacao'] },
};

let usersStore;
let reportsStore;
let server;
let baseUrl;

const tokenDe = (id) => jwt.sign({ id }, process.env.JWT_SECRET);

const hydrateFakeUser = (raw) => {
  if (!raw) return null;
  const orgao = raw.orgao_id ? ORGAOS_DB[raw.orgao_id] : null;
  const inst = {
    ...raw,
    orgao: orgao ? { id: orgao.id, nome: orgao.nome, sigla: orgao.sigla, email_contato: orgao.email_contato } : null,
    categorias_permitidas: raw.role === 'orgao' ? (orgao ? [...orgao.categorias] : []) : null,
  };
  inst.verificarSenha = async (plain) => bcrypt.compare(plain, inst.senha || '');
  inst.toJSON = () => {
    const copy = { ...inst };
    delete copy.senha;
    delete copy.verificarSenha;
    delete copy.toJSON;
    delete copy.get;
    return copy;
  };
  inst.get = inst.toJSON;
  return inst;
};

const hydrateFakeReport = (raw, include = false) => {
  if (!raw) return null;
  const inst = { ...raw };
  if (include) {
    if (inst.anonimo) {
      inst.autor = { nome: 'Anônimo', anonimo: true };
      delete inst.user_id;
    } else {
      const autor = usersStore.get(raw.user_id);
      inst.autor = autor ? { id: autor.id, nome: autor.nome, email: autor.email, role: autor.role } : null;
    }
  }
  inst.update = async (changes) => {
    Object.assign(raw, changes);
    Object.assign(inst, changes);
    return inst;
  };
  inst.destroy = async () => {
    reportsStore.delete(raw.id);
  };
  inst.toJSON = () => {
    const copy = { ...inst };
    delete copy.update;
    delete copy.destroy;
    delete copy.toJSON;
    return copy;
  };
  return inst;
};

const matchWhere = (item, where = {}) => {
  for (const [field, value] of Object.entries(where)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (!value.includes(item[field])) return false;
    } else if (item[field] !== value) {
      return false;
    }
  }
  return true;
};

const requestJson = async (rota, { method = 'GET', token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${rota}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, corpo: await res.json() };
};

before(async () => {
  mock.method(Orgao, 'findById', async (id) => ORGAOS_DB[Number(id)] || null);
  mock.method(Orgao, 'findAllActive', async () => Object.values(ORGAOS_DB));

  mock.method(User, 'findOne', async ({ where = {} } = {}) => {
    for (const raw of usersStore.values()) {
      if (matchWhere(raw, where)) return hydrateFakeUser(raw);
    }
    return null;
  });

  mock.method(User, 'findByPk', async (id) => hydrateFakeUser(usersStore.get(id)));

  mock.method(User, 'create', async (data) => {
    const id = data.id || `user-${usersStore.size + 1}`;
    const senha = await bcrypt.hash(data.senha, 4);
    const raw = {
      id,
      nome: data.nome,
      email: data.email,
      senha,
      role: data.role || 'user',
      orgao_id: data.orgao_id || null,
      ativo: 1,
    };
    usersStore.set(id, raw);
    return hydrateFakeUser(raw);
  });

  mock.method(User, 'listarParaAdmin', async () => Array.from(usersStore.values()).map((u) => ({
    id: u.id, nome: u.nome, email: u.email, role: u.role, ativo: u.ativo === 1,
  })));

  mock.method(User, 'definirAtivo', async (id, ativo) => {
    usersStore.get(id).ativo = ativo ? 1 : 0;
  });

  mock.method(Report, 'findByPk', async (id, opts = {}) => {
    return hydrateFakeReport(reportsStore.get(id), Boolean(opts.include));
  });

  mock.method(Report, 'findAll', async ({ where = {}, include = false } = {}) => {
    return Array.from(reportsStore.values())
      .filter((r) => matchWhere(r, where))
      .map((r) => hydrateFakeReport(r, Boolean(include)));
  });

  mock.method(Report, 'findAndCountAll', async ({ where = {}, include = false, limit = 20, offset = 0 } = {}) => {
    const matched = Array.from(reportsStore.values()).filter((r) => matchWhere(r, where));
    const slice = matched.slice(offset, offset + limit).map((r) => hydrateFakeReport(r, Boolean(include)));
    return { count: matched.length, rows: slice };
  });

  mock.method(Report, 'countGrouped', async ({ where = {} } = {}) => {
    const matched = Array.from(reportsStore.values()).filter((r) => matchWhere(r, where));
    const por_status = {};
    const por_categoria = {};
    for (const r of matched) {
      por_status[r.status] = (por_status[r.status] || 0) + 1;
      por_categoria[r.categoria] = (por_categoria[r.categoria] || 0) + 1;
    }
    return { total: matched.length, por_status, por_categoria };
  });

  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  mock.restoreAll();
});

beforeEach(async () => {
  const hash = await bcrypt.hash('123456', 4);
  usersStore = new Map([
    ['u-admin', { id: 'u-admin', nome: 'Admin', email: 'admin@prefeitura.gov.br', senha: hash, role: 'admin', orgao_id: null, ativo: 1 }],
    ['u-cidadao-1', { id: 'u-cidadao-1', nome: 'Maria', email: 'maria@email.com', senha: hash, role: 'user', orgao_id: null, ativo: 1 }],
    ['u-cidadao-2', { id: 'u-cidadao-2', nome: 'João', email: 'joao@email.com', senha: hash, role: 'user', orgao_id: null, ativo: 1 }],
    ['u-celesc', { id: 'u-celesc', nome: 'Equipe CELESC', email: 'energia@celesc.com.br', senha: hash, role: 'orgao', orgao_id: 6, ativo: 1 }],
    ['u-visan', { id: 'u-visan', nome: 'Equipe VISAN', email: 'saneamento@visan.sc.gov.br', senha: hash, role: 'orgao', orgao_id: 7, ativo: 1 }],
    ['u-siu', { id: 'u-siu', nome: 'Equipe SIU', email: 'infraestrutura@videira.sc.gov.br', senha: hash, role: 'orgao', orgao_id: 1, ativo: 1 }],
  ]);

  reportsStore = new Map([
    ['rep-energia-1', { id: 'rep-energia-1', titulo: 'Poste apagado', categoria: 'iluminacao', status: 'pendente', user_id: 'u-cidadao-1', anonimo: false, latitude: -27.0085, longitude: -51.1517, criado_em: '2026-11-01T10:00:00.000Z' }],
    ['rep-esgoto-1', { id: 'rep-esgoto-1', titulo: 'Vazamento de esgoto', categoria: 'esgoto', status: 'em_analise', user_id: 'u-cidadao-2', anonimo: false, latitude: -27.0086, longitude: -51.1518, criado_em: '2026-11-01T11:00:00.000Z' }],
    ['rep-buraco-1', { id: 'rep-buraco-1', titulo: 'Buraco na avenida', categoria: 'buraco', status: 'pendente', user_id: 'u-cidadao-1', anonimo: true, latitude: -27.0087, longitude: -51.1519, criado_em: '2026-11-01T12:00:00.000Z' }],
    ['rep-lixo-1', { id: 'rep-lixo-1', titulo: 'Descarte irregular', categoria: 'lixo', status: 'resolvido', user_id: 'u-cidadao-2', anonimo: false, latitude: -27.0088, longitude: -51.1520, criado_em: '2026-11-01T13:00:00.000Z' }],
  ]);
});

test('POST /users/register cria sempre cidadão, mesmo com e-mail de órgão', async () => {
  usersStore.delete('u-celesc');

  const res = await requestJson('/users/register', {
    method: 'POST',
    body: { nome: 'Novo CELESC', email: 'energia@celesc.com.br', senha: 'secret' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.corpo.data.user.role, 'user');
  assert.equal(res.corpo.data.user.orgao, null);
});

test('POST /users/login mantém o papel de cidadão cujo e-mail coincide com o de um órgão', async () => {
  usersStore.get('u-celesc').role = 'user';
  usersStore.get('u-celesc').orgao_id = null;

  const res = await requestJson('/users/login', {
    method: 'POST',
    body: { email: 'energia@celesc.com.br', senha: '123456' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.corpo.data.user.role, 'user');
});

test('rotas /orgaos são restritas ao admin', async () => {
  for (const id of ['u-cidadao-1', 'u-celesc']) {
    const lista = await requestJson('/orgaos', { token: tokenDe(id) });
    assert.equal(lista.status, 403);
    const criar = await requestJson('/orgaos/contas', {
      method: 'POST',
      token: tokenDe(id),
      body: { nome: 'X', email: 'x@orgao.gov.br', senha: '123456', orgao_id: 6 },
    });
    assert.equal(criar.status, 403);
  }
  assert.equal((await requestJson('/orgaos')).status, 401);
});

test('admin lista órgãos e cria conta que entra com papel e categorias do órgão', async () => {
  const lista = await requestJson('/orgaos', { token: tokenDe('u-admin') });
  assert.equal(lista.status, 200);
  assert.ok(lista.corpo.data.orgaos.some((o) => o.sigla === 'CELESC'));

  const criar = await requestJson('/orgaos/contas', {
    method: 'POST',
    token: tokenDe('u-admin'),
    body: { nome: 'Plantão CELESC', email: ' Plantao@CELESC.com.br ', senha: '123456', orgao_id: 6, role: 'admin' },
  });
  assert.equal(criar.status, 201);
  assert.equal(criar.corpo.data.user.role, 'orgao');
  assert.equal(criar.corpo.data.user.email, 'plantao@celesc.com.br');
  assert.equal(criar.corpo.data.user.orgao.sigla, 'CELESC');
  assert.deepEqual(criar.corpo.data.user.categorias_permitidas, ['iluminacao']);

  const login = await requestJson('/users/login', {
    method: 'POST',
    body: { email: 'plantao@celesc.com.br', senha: '123456' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.corpo.data.user.role, 'orgao');
});

test('criação de conta de órgão valida dados, órgão e e-mail repetido', async () => {
  const token = tokenDe('u-admin');
  const base = { nome: 'Equipe', email: 'nova@orgao.gov.br', senha: '123456', orgao_id: 6 };

  const semCampos = await requestJson('/orgaos/contas', { method: 'POST', token, body: { nome: 'Equipe' } });
  assert.equal(semCampos.status, 400);

  const senhaCurta = await requestJson('/orgaos/contas', { method: 'POST', token, body: { ...base, senha: '123' } });
  assert.equal(senhaCurta.status, 400);

  const orgaoInexistente = await requestJson('/orgaos/contas', { method: 'POST', token, body: { ...base, orgao_id: 999 } });
  assert.equal(orgaoInexistente.status, 400);

  const repetido = await requestJson('/orgaos/contas', { method: 'POST', token, body: { ...base, email: 'maria@email.com' } });
  assert.equal(repetido.status, 409);
});

test('rotas de gestão de usuários são restritas ao admin', async () => {
  for (const id of ['u-cidadao-1', 'u-celesc']) {
    assert.equal((await requestJson('/users', { token: tokenDe(id) })).status, 403);
    const alterar = await requestJson('/users/u-cidadao-2/status', { method: 'PATCH', token: tokenDe(id), body: { ativo: false } });
    assert.equal(alterar.status, 403);
  }
  assert.equal((await requestJson('/users')).status, 401);
});

test('admin lista usuários sem expor senha', async () => {
  const res = await requestJson('/users', { token: tokenDe('u-admin') });
  assert.equal(res.status, 200);
  assert.equal(res.corpo.data.usuarios.length, usersStore.size);
  assert.ok(res.corpo.data.usuarios.every((u) => !('senha' in u)));
});

test('conta inativada perde login e token; reativada volta a funcionar', async () => {
  const admin = tokenDe('u-admin');
  const tokenMaria = tokenDe('u-cidadao-1');
  const credenciais = { email: 'maria@email.com', senha: '123456' };

  const inativar = await requestJson('/users/u-cidadao-1/status', { method: 'PATCH', token: admin, body: { ativo: false } });
  assert.equal(inativar.status, 200);

  const login = await requestJson('/users/login', { method: 'POST', body: credenciais });
  assert.equal(login.status, 403);
  assert.equal((await requestJson('/users/profile', { token: tokenMaria })).status, 401);

  const senhaErrada = await requestJson('/users/login', { method: 'POST', body: { ...credenciais, senha: 'errada' } });
  assert.equal(senhaErrada.status, 401);

  await requestJson('/users/u-cidadao-1/status', { method: 'PATCH', token: admin, body: { ativo: true } });
  assert.equal((await requestJson('/users/login', { method: 'POST', body: credenciais })).status, 200);
  assert.equal((await requestJson('/users/profile', { token: tokenMaria })).status, 200);
});

test('alteração de status valida alvo e corpo, e não inativa administradores', async () => {
  const token = tokenDe('u-admin');
  const patch = (id, body) => requestJson(`/users/${id}/status`, { method: 'PATCH', token, body });

  assert.equal((await patch('u-admin', { ativo: false })).status, 403);
  assert.equal((await patch('nao-existe', { ativo: false })).status, 404);
  assert.equal((await patch('u-cidadao-1', { ativo: 'nao' })).status, 400);
  assert.equal((await patch('u-cidadao-1', {})).status, 400);
});

test('GET /reports isola listagem: energia vê só iluminação, saneamento vê só esgoto e SIU vê só suas categorias', async () => {
  const celescRes = await requestJson('/reports', { token: tokenDe('u-celesc') });
  assert.equal(celescRes.status, 200);
  assert.deepEqual(celescRes.corpo.data.reports.map((r) => r.id), ['rep-energia-1']);

  const visanRes = await requestJson('/reports', { token: tokenDe('u-visan') });
  assert.equal(visanRes.status, 200);
  assert.deepEqual(visanRes.corpo.data.reports.map((r) => r.id), ['rep-esgoto-1']);

  const siuRes = await requestJson('/reports', { token: tokenDe('u-siu') });
  assert.equal(siuRes.status, 200);
  assert.deepEqual(
    siuRes.corpo.data.reports.map((r) => r.id).sort(),
    ['rep-buraco-1', 'rep-energia-1']
  );

  // Tentativa de forçar filtro por categoria de outro órgão retorna vazio
  const tentativaCruzada = await requestJson('/reports?categoria=esgoto', { token: tokenDe('u-celesc') });
  assert.equal(tentativaCruzada.status, 200);
  assert.deepEqual(tentativaCruzada.corpo.data.reports, []);
  assert.equal(tentativaCruzada.corpo.data.paginacao.total, 0);
});

test('GET /reports/nearby e GET /reports/stats respeitam isolamento por categoria do órgão', async () => {
  const nearbyCelesc = await requestJson('/reports/nearby?lat=-27.0085&lng=-51.1517&raio=5', {
    token: tokenDe('u-celesc'),
  });
  assert.equal(nearbyCelesc.status, 200);
  assert.deepEqual(nearbyCelesc.corpo.data.reports.map((r) => r.id), ['rep-energia-1']);

  const nearbyVisan = await requestJson('/reports/nearby?lat=-27.0085&lng=-51.1517&raio=5', {
    token: tokenDe('u-visan'),
  });
  assert.equal(nearbyVisan.status, 200);
  assert.deepEqual(nearbyVisan.corpo.data.reports.map((r) => r.id), ['rep-esgoto-1']);

  const statsCelesc = await requestJson('/reports/stats', { token: tokenDe('u-celesc') });
  assert.equal(statsCelesc.status, 200);
  assert.equal(statsCelesc.corpo.data.total, 1);
  assert.deepEqual(statsCelesc.corpo.data.por_categoria, { iluminacao: 1 });

  const statsVisan = await requestJson('/reports/stats', { token: tokenDe('u-visan') });
  assert.equal(statsVisan.status, 200);
  assert.equal(statsVisan.corpo.data.total, 1);
  assert.deepEqual(statsVisan.corpo.data.por_categoria, { esgoto: 1 });
});

test('GET /reports/:id bloqueia acesso cruzado com 403 e permite categorias autorizadas', async () => {
  // CELESC acessa iluminação -> 200; acessa esgoto -> 403
  const celescOk = await requestJson('/reports/rep-energia-1', { token: tokenDe('u-celesc') });
  assert.equal(celescOk.status, 200);
  assert.equal(celescOk.corpo.data.report.id, 'rep-energia-1');

  const celescBloqueado = await requestJson('/reports/rep-esgoto-1', { token: tokenDe('u-celesc') });
  assert.equal(celescBloqueado.status, 403);

  // VISAN acessa esgoto -> 200; acessa iluminação -> 403
  const visanOk = await requestJson('/reports/rep-esgoto-1', { token: tokenDe('u-visan') });
  assert.equal(visanOk.status, 200);
  assert.equal(visanOk.corpo.data.report.id, 'rep-esgoto-1');

  const visanBloqueado = await requestJson('/reports/rep-energia-1', { token: tokenDe('u-visan') });
  assert.equal(visanBloqueado.status, 403);

  // ID inexistente -> 404
  const notFound = await requestJson('/reports/nao-existe', { token: tokenDe('u-celesc') });
  assert.equal(notFound.status, 404);
});

test('PATCH /reports/:id/status permite órgão atualizar apenas sua categoria e bloqueia acesso cruzado', async () => {
  const ok = await requestJson('/reports/rep-energia-1/status', {
    method: 'PATCH',
    token: tokenDe('u-celesc'),
    body: { status: 'em_andamento' },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.corpo.data.report.status, 'em_andamento');

  const bloqueado = await requestJson('/reports/rep-esgoto-1/status', {
    method: 'PATCH',
    token: tokenDe('u-celesc'),
    body: { status: 'resolvido' },
  });
  assert.equal(bloqueado.status, 403);
  assert.equal(reportsStore.get('rep-esgoto-1').status, 'em_analise');
});

test('sem regressão: cidadão vê apenas suas ocorrências (inclusive anônimas) e admin mantém acesso total', async () => {
  // Cidadão 1 lista apenas suas 2 ocorrências (rep-energia-1 e rep-buraco-1 anônima)
  const cidadaoList = await requestJson('/reports', { token: tokenDe('u-cidadao-1') });
  assert.equal(cidadaoList.status, 200);
  assert.deepEqual(
    cidadaoList.corpo.data.reports.map((r) => r.id).sort(),
    ['rep-buraco-1', 'rep-energia-1']
  );

  // Cidadão 1 acessa própria ocorrência anônima por ID -> 200; de outro cidadão -> 403
  const propriaAnonima = await requestJson('/reports/rep-buraco-1', { token: tokenDe('u-cidadao-1') });
  assert.equal(propriaAnonima.status, 200);

  const deOutro = await requestJson('/reports/rep-esgoto-1', { token: tokenDe('u-cidadao-1') });
  assert.equal(deOutro.status, 403);

  // Cidadão não pode alterar status
  const cidadaoStatus = await requestJson('/reports/rep-energia-1/status', {
    method: 'PATCH',
    token: tokenDe('u-cidadao-1'),
    body: { status: 'resolvido' },
  });
  assert.equal(cidadaoStatus.status, 403);

  // Órgão não pode deletar ocorrência de cidadão
  const orgaoDelete = await requestJson('/reports/rep-energia-1', {
    method: 'DELETE',
    token: tokenDe('u-celesc'),
  });
  assert.equal(orgaoDelete.status, 403);

  // Admin vê todas as 4 ocorrências, consulta qualquer ID, estatísticas totais e altera qualquer status
  const adminList = await requestJson('/reports', { token: tokenDe('u-admin') });
  assert.equal(adminList.status, 200);
  assert.equal(adminList.corpo.data.reports.length, 4);

  const adminStats = await requestJson('/reports/stats', { token: tokenDe('u-admin') });
  assert.equal(adminStats.status, 200);
  assert.equal(adminStats.corpo.data.total, 4);

  const adminById = await requestJson('/reports/rep-esgoto-1', { token: tokenDe('u-admin') });
  assert.equal(adminById.status, 200);

  const adminStatus = await requestJson('/reports/rep-esgoto-1/status', {
    method: 'PATCH',
    token: tokenDe('u-admin'),
    body: { status: 'resolvido' },
  });
  assert.equal(adminStatus.status, 200);
  assert.equal(adminStatus.corpo.data.report.status, 'resolvido');
});
