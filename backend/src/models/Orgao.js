const db = require('../config/db');

const Orgao = {
  async findBySigla(sigla) {
    const rows = await db.query(
      'SELECT * FROM orgaos_publicos WHERE sigla = ? AND ativo = 1 LIMIT 1',
      [sigla]
    );
    return rows[0] || null;
  },

  async findById(id) {
    if (!id) return null;
    const rows = await db.query(
      'SELECT * FROM orgaos_publicos WHERE id = ? AND ativo = 1 LIMIT 1',
      [id]
    );
    return rows[0] || null;
  },


  async findCategoriasByOrgaoId(orgaoId) {
    if (!orgaoId) return [];
    const rows = await db.query(
      `SELECT oc.categoria_codigo
       FROM orgao_categorias oc
       JOIN report_categories rc ON rc.codigo = oc.categoria_codigo
       WHERE oc.orgao_id = ? AND rc.ativo = 1
       ORDER BY rc.ordem ASC, oc.categoria_codigo ASC`,
      [orgaoId]
    );
    return rows.map((row) => row.categoria_codigo);
  },

  async findAllActive() {
    const orgaos = await db.query('SELECT id, nome, sigla FROM orgaos_publicos WHERE ativo = 1 ORDER BY nome ASC');
    return Promise.all(orgaos.map(async (o) => ({
      id: Number(o.id),
      nome: o.nome,
      sigla: o.sigla,
      categorias: await this.findCategoriasByOrgaoId(o.id),
    })));
  },
};

module.exports = Orgao;
