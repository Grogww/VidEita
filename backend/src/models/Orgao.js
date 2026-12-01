const db = require('../config/db');

const normalizarEmail = (email) => String(email || '').trim().toLowerCase();

const extrairDominio = (email) => {
  const norm = normalizarEmail(email);
  const idx = norm.lastIndexOf('@');
  if (idx < 0 || idx === norm.length - 1) return null;
  return norm.slice(idx); // inclui '@'
};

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

  async findAllActive() {
    return db.query('SELECT * FROM orgaos_publicos WHERE ativo = 1 ORDER BY nome ASC');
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

  async listEmailRegrasAtivas() {
    return db.query(
      `SELECT r.id, r.orgao_id, r.tipo, r.padrao, o.nome AS orgao_nome, o.sigla AS orgao_sigla, o.email_contato
       FROM orgao_email_regras r
       JOIN orgaos_publicos o ON o.id = r.orgao_id
       WHERE r.ativo = 1 AND o.ativo = 1
       ORDER BY FIELD(r.tipo, 'email', 'dominio'), r.id ASC`
    );
  },

  async findByEmail(email) {
    const emailNorm = normalizarEmail(email);
    if (!emailNorm) return null;

    // Prioridade 1: correspondência exata de e-mail cadastrado na tabela
    let rows = await db.query(
      `SELECT o.id, o.nome, o.sigla, o.email_contato
       FROM orgao_email_regras r
       JOIN orgaos_publicos o ON o.id = r.orgao_id
       WHERE r.ativo = 1 AND o.ativo = 1
         AND r.tipo = 'email'
         AND LOWER(r.padrao) = ?
       LIMIT 1`,
      [emailNorm]
    );

    // Prioridade 2: correspondência opcional por domínio cadastrado na tabela
    if (!rows.length) {
      const dominio = extrairDominio(emailNorm);
      if (dominio) {
        const dominioSemArroba = dominio.slice(1);
        rows = await db.query(
          `SELECT o.id, o.nome, o.sigla, o.email_contato
           FROM orgao_email_regras r
           JOIN orgaos_publicos o ON o.id = r.orgao_id
           WHERE r.ativo = 1 AND o.ativo = 1
             AND r.tipo = 'dominio'
             AND (LOWER(r.padrao) = ? OR LOWER(r.padrao) = ?)
           LIMIT 1`,
          [dominio, dominioSemArroba]
        );
      }
    }

    if (!rows.length) return null;

    const orgao = rows[0];
    const categorias = await this.findCategoriasByOrgaoId(orgao.id);
    return { ...orgao, categorias };
  },
};

module.exports = Orgao;
