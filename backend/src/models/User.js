const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const db = require('../config/db');
const Orgao = require('./Orgao');

const baseSelect = `
  SELECT
    u.*,
    o.nome AS orgao_nome,
    o.sigla AS orgao_sigla,
    o.email_contato AS orgao_email_contato
  FROM users u
  LEFT JOIN orgaos_publicos o ON o.id = u.orgao_id AND o.ativo = 1
`;

const wrapUser = (raw, categoriasPermitidas = null) => {
  if (!raw) return null;
  const inst = { ...raw };

  if (inst.orgao_id && inst.orgao_nome) {
    inst.orgao = {
      id: Number(inst.orgao_id),
      nome: inst.orgao_nome,
      sigla: inst.orgao_sigla,
      email_contato: inst.orgao_email_contato || null,
    };
  } else {
    inst.orgao = null;
  }

  delete inst.orgao_nome;
  delete inst.orgao_sigla;
  delete inst.orgao_email_contato;

  inst.orgao_id = inst.orgao_id ? Number(inst.orgao_id) : null;
  inst.categorias_permitidas = inst.role === 'orgao' ? (categoriasPermitidas || []) : null;

  inst.verificarSenha = async (plain) => bcrypt.compare(plain, inst.senha || '');

  inst.toJSON = () => {
    const value = db.serialize(inst);
    delete value.senha;
    return value;
  };

  inst.get = inst.toJSON;
  return inst;
};

const hydrateUser = async (row, { attributes } = {}) => {
  if (!row) return null;
  let copy = { ...row };
  if (attributes?.exclude?.length) {
    attributes.exclude.forEach((field) => delete copy[field]);
  }
  let categorias = null;
  if (copy.role === 'orgao' && copy.orgao_id) {
    categorias = await Orgao.findCategoriasByOrgaoId(copy.orgao_id);
  }
  return wrapUser(copy, categorias);
};

const buildWhere = (where = {}) => {
  const entries = Object.entries(where).filter(([, value]) => value !== undefined && value !== null);
  if (!entries.length) return { clause: '', params: [] };
  return {
    clause: `WHERE ${entries.map(([field]) => `u.${field} = ?`).join(' AND ')}`,
    params: entries.map(([, value]) => value),
  };
};

const User = {
  async create(data) {
    const id = data.id || randomUUID();
    const hash = await bcrypt.hash(data.senha, 12);
    await db.execute(
      `INSERT INTO users (id, nome, email, google_id, senha, role, orgao_id, ativo, telefone, bairro)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.nome,
        data.email,
        data.google_id || null,
        hash,
        data.role || 'user',
        data.orgao_id || null,
        data.ativo === undefined ? 1 : Number(data.ativo),
        data.telefone || null,
        data.bairro || null,
      ]
    );
    return this.findByPk(id);
  },

  async findByPk(id, { attributes } = {}) {
    const rows = await db.query(`${baseSelect} WHERE u.id = ? LIMIT 1`, [id]);
    if (!rows.length) return null;
    return hydrateUser(rows[0], { attributes });
  },

  async findOne({ where = {} } = {}) {
    const { clause, params } = buildWhere(where);
    const rows = await db.query(`${baseSelect} ${clause} LIMIT 1`, params);
    return hydrateUser(rows[0]);
  },

  async linkGoogleAccount(id, googleId, nome) {
    await db.execute(
      `UPDATE users SET google_id = ?, nome = COALESCE(NULLIF(?, ''), nome) WHERE id = ?`,
      [googleId, nome || null, id]
    );
    return this.findByPk(id);
  },

  async findAll({ where = {}, order } = {}) {
    const { clause, params } = buildWhere(where);
    let orderClause = 'ORDER BY u.criado_em DESC';
    if (order?.length) {
      orderClause = `ORDER BY ${order.map(([field, dir]) => `u.${field} ${String(dir).toUpperCase() === 'ASC' ? 'ASC' : 'DESC'}`).join(', ')}`;
    }
    const rows = await db.query(`${baseSelect} ${clause} ${orderClause}`, params);
    return Promise.all(rows.map((row) => hydrateUser(row)));
  },

  async listarParaAdmin() {
    const rows = await db.query(
      `SELECT u.id, u.nome, u.email, u.role, u.ativo, u.criado_em, o.sigla AS orgao_sigla, o.nome AS orgao_nome
       FROM users u
       LEFT JOIN orgaos_publicos o ON o.id = u.orgao_id
       ORDER BY u.criado_em DESC`
    );
    return rows.map((row) => ({ ...db.serialize(row), ativo: Number(row.ativo) === 1 }));
  },

  async definirAtivo(id, ativo) {
    await db.execute('UPDATE users SET ativo = ? WHERE id = ?', [ativo ? 1 : 0, id]);
  },
};

module.exports = User;
