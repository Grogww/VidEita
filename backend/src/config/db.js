const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const {
  DEFAULT_ORGAO_CATEGORIAS,
  DEFAULT_ORGAO_CONTATO_EMAILS,
  obterRegrasConfiguradas,
} = require('./orgaoEmailConfig');

let pool;

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'base_projeto_integrador',
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  decimalNumbers: true,
  dateStrings: false,
  charset: 'utf8mb4',
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const getPool = () => {
  if (!pool) pool = mysql.createPool(config);
  return pool;
};

const execute = async (sql, params = []) => {
  const [result] = await getPool().execute(sql, params);
  return result;
};

const query = async (sql, params = []) => {
  const [rows] = await getPool().query(sql, params);
  return rows;
};

const serialize = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  ['update', 'destroy', 'toJSON', 'get', 'verificarSenha'].forEach(k => delete copy[k]);
  Object.keys(copy).forEach(k => {
    if (copy[k] instanceof Date) copy[k] = copy[k].toISOString();
    if (copy[k] && typeof copy[k] === 'object' && !Array.isArray(copy[k])) {
      copy[k] = serialize(copy[k]);
    }
  });
  return copy;
};

const normalizeBool = (value) => value === true || value === 1 || value === '1' || value === 'true';


const ensureGoogleAuthColumns = async () => {
  try {
    const columns = await query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_id'`,
      [config.database]
    );

    if (!columns.length) {
      await execute(`ALTER TABLE users ADD COLUMN google_id VARCHAR(255) NULL AFTER email`);
      console.log('🔐 Coluna users.google_id criada');
    }

    const indexes = await query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND INDEX_NAME = 'uk_users_google_id'`,
      [config.database]
    );

    if (!indexes.length) {
      await execute(`ALTER TABLE users ADD UNIQUE KEY uk_users_google_id (google_id)`);
      console.log('🔐 Índice users.google_id criado');
    }
  } catch (err) {
    console.log(`⚠️ Não foi possível ajustar colunas do Google Auth: ${err.message}`);
  }
};

// Os scripts de database/init só rodam com o volume vazio. Isto cobre bancos já criados.
const ensureAiSchema = async () => {
  try {
    await execute(`
      CREATE TABLE IF NOT EXISTS ai_analysis_logs (
        id CHAR(36) NOT NULL,
        user_id CHAR(36) NULL,
        report_id CHAR(36) NULL,
        imagem_sha256 CHAR(64) NOT NULL,
        modelo VARCHAR(60) NULL,
        resultado ENUM('aprovada','bloqueada_impropria','bloqueada_fora_escopo','indisponivel') NOT NULL,
        motivo VARCHAR(500) NULL,
        resposta_json JSON NULL,
        tempo_ms INT UNSIGNED NULL,
        erro VARCHAR(500) NULL,
        consumido_em DATETIME(3) NULL,
        criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY idx_ai_analysis_logs_user_created (user_id, criado_em),
        KEY idx_ai_analysis_logs_report (report_id),
        KEY idx_ai_analysis_logs_resultado (resultado, criado_em),
        CONSTRAINT fk_ai_analysis_logs_user
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE SET NULL ON UPDATE CASCADE,
        CONSTRAINT fk_ai_analysis_logs_report
          FOREIGN KEY (report_id) REFERENCES reports(id)
          ON DELETE SET NULL ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const orgaos = [
      ['Centrais Elétricas de Santa Catarina', 'CELESC', 'Rede elétrica e postes.'],
      ['VISAN', 'VISAN', 'Abastecimento de água e esgoto.'],
    ];

    for (const [nome, sigla, endereco] of orgaos) {
      const existente = await query('SELECT id FROM orgaos_publicos WHERE sigla = ? LIMIT 1', [sigla]);
      if (!existente.length) {
        await execute('INSERT INTO orgaos_publicos (nome, sigla, endereco) VALUES (?, ?, ?)', [nome, sigla, endereco]);
        console.log(`🏛️ Órgão ${sigla} criado`);
      }
    }
  } catch (err) {
    console.log(`⚠️ Não foi possível ajustar o schema do módulo de IA: ${err.message}`);
  }
};

const ensureOrgaoPermissionsSchema = async () => {
  try {
    // 1. Garante role 'orgao' em users.role sem perda de dados
    const roleColumns = await query(
      `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`,
      [config.database]
    );

    if (roleColumns.length && !String(roleColumns[0].COLUMN_TYPE).includes("'orgao'")) {
      await execute(
        `ALTER TABLE users MODIFY COLUMN role ENUM('user','orgao','admin') NOT NULL DEFAULT 'user'`
      );
      console.log("🏛️ Role 'orgao' adicionada à coluna users.role");
    }

    // 2. Garante coluna users.orgao_id, índice e chave estrangeira
    const orgaoColumns = await query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'orgao_id'`,
      [config.database]
    );

    if (!orgaoColumns.length) {
      await execute(`ALTER TABLE users ADD COLUMN orgao_id BIGINT UNSIGNED NULL AFTER role`);
      console.log('🏛️ Coluna users.orgao_id criada');
    }

    const orgaoIndexes = await query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_orgao'`,
      [config.database]
    );

    if (!orgaoIndexes.length) {
      await execute(`ALTER TABLE users ADD KEY idx_users_orgao (orgao_id)`);
    }

    const orgaoFks = await query(
      `SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'fk_users_orgao'`,
      [config.database]
    );

    if (!orgaoFks.length) {
      await execute(
        `ALTER TABLE users
         ADD CONSTRAINT fk_users_orgao
         FOREIGN KEY (orgao_id) REFERENCES orgaos_publicos(id)
         ON DELETE SET NULL ON UPDATE CASCADE`
      );
    }

    // 3. Garante tabelas de categorias por órgão e regras de e-mail por órgão
    await execute(`
      CREATE TABLE IF NOT EXISTS orgao_categorias (
        orgao_id BIGINT UNSIGNED NOT NULL,
        categoria_codigo VARCHAR(30) NOT NULL,
        criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (orgao_id, categoria_codigo),
        KEY idx_orgao_categorias_categoria (categoria_codigo),
        CONSTRAINT fk_orgao_categorias_orgao
          FOREIGN KEY (orgao_id) REFERENCES orgaos_publicos(id)
          ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT fk_orgao_categorias_categoria
          FOREIGN KEY (categoria_codigo) REFERENCES report_categories(codigo)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await execute(`
      CREATE TABLE IF NOT EXISTS orgao_email_regras (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        orgao_id BIGINT UNSIGNED NOT NULL,
        tipo ENUM('email','dominio') NOT NULL DEFAULT 'email',
        padrao VARCHAR(180) NOT NULL,
        ativo TINYINT(1) NOT NULL DEFAULT 1,
        criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        atualizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uk_orgao_email_regras_tipo_padrao (tipo, padrao),
        KEY idx_orgao_email_regras_orgao (orgao_id),
        KEY idx_orgao_email_regras_ativo (ativo),
        CONSTRAINT fk_orgao_email_regras_orgao
          FOREIGN KEY (orgao_id) REFERENCES orgaos_publicos(id)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 4. Atualiza e-mail de contato padrão em órgãos que ainda não possuem
    for (const [sigla, emailContato] of Object.entries(DEFAULT_ORGAO_CONTATO_EMAILS)) {
      await execute(
        `UPDATE orgaos_publicos SET email_contato = ? WHERE sigla = ? AND (email_contato IS NULL OR email_contato = '')`,
        [emailContato, sigla]
      );
    }

    // 5. Semeia categorias permitidas por órgão (idempotente)
    for (const [sigla, categorias] of Object.entries(DEFAULT_ORGAO_CATEGORIAS)) {
      for (const categoria of categorias) {
        await execute(
          `INSERT IGNORE INTO orgao_categorias (orgao_id, categoria_codigo)
           SELECT o.id, ? FROM orgaos_publicos o WHERE o.sigla = ?`,
          [categoria, sigla]
        );
      }
    }

    // 6. Semeia regras de e-mail configuradas (idempotente)
    const regras = obterRegrasConfiguradas();
    for (const regra of regras) {
      await execute(
        `INSERT IGNORE INTO orgao_email_regras (orgao_id, tipo, padrao, ativo)
         SELECT o.id, ?, ?, 1 FROM orgaos_publicos o WHERE o.sigla = ?`,
        [regra.tipo, regra.padrao, regra.sigla]
      );
    }

    // 7. Categoriza retroativamente usuários já existentes que correspondam às regras
    await sincronizarUsuariosExistentesComOrgaos();
  } catch (err) {
    console.log(`⚠️ Não foi possível ajustar o schema de permissões por órgão: ${err.message}`);
  }
};

const sincronizarUsuariosExistentesComOrgaos = async () => {
  const regras = await query(
    `SELECT r.orgao_id, r.tipo, LOWER(r.padrao) AS padrao
     FROM orgao_email_regras r
     JOIN orgaos_publicos o ON o.id = r.orgao_id
     WHERE r.ativo = 1 AND o.ativo = 1
     ORDER BY FIELD(r.tipo, 'email', 'dominio'), r.id ASC`
  );

  const usuarios = await query(
    `SELECT id, email, role, orgao_id FROM users WHERE role <> 'admin'`
  );

  let atualizados = 0;
  for (const u of usuarios) {
    const emailNorm = String(u.email || '').trim().toLowerCase();
    const idx = emailNorm.lastIndexOf('@');
    const dominio = idx >= 0 ? emailNorm.slice(idx) : null;

    const regraExata = regras.find((r) => r.tipo === 'email' && r.padrao === emailNorm);
    const regraDominio = !regraExata && dominio
      ? regras.find((r) => r.tipo === 'dominio' && (r.padrao === dominio || `@${r.padrao}` === dominio))
      : null;

    const matched = regraExata || regraDominio;
    const novoRole = matched ? 'orgao' : 'user';
    const novoOrgaoId = matched ? Number(matched.orgao_id) : null;
    const atualOrgaoId = u.orgao_id ? Number(u.orgao_id) : null;

    if (u.role !== novoRole || atualOrgaoId !== novoOrgaoId) {
      await execute(
        `UPDATE users SET role = ?, orgao_id = ? WHERE id = ?`,
        [novoRole, novoOrgaoId, u.id]
      );
      atualizados += 1;
    }
  }

  if (atualizados > 0) {
    console.log(`🏛️ ${atualizados} usuário(s) categorizado(s) conforme as regras de órgãos públicos`);
  }
};

const ensureSeedOrgaoUsers = async () => {
  if (String(process.env.SEED_ORGAO_USERS || '').toLowerCase() !== 'true') return;
  const password = process.env.SEED_ORGAO_PASSWORD || process.env.SEED_ADMIN_PASSWORD;
  if (!password) return;

  const regrasEmail = obterRegrasConfiguradas().filter((r) => r.tipo === 'email');
  const hash = await bcrypt.hash(password, 12);

  for (const regra of regrasEmail) {
    const orgaoRows = await query('SELECT id FROM orgaos_publicos WHERE sigla = ? AND ativo = 1 LIMIT 1', [regra.sigla]);
    if (!orgaoRows.length) continue;

    const orgaoId = Number(orgaoRows[0].id);
    const existing = await query('SELECT id, role FROM users WHERE email = ? LIMIT 1', [regra.padrao]);

    if (existing.length) {
      if (existing[0].role !== 'admin') {
        await execute(
          'UPDATE users SET nome = ?, senha = ?, role = ?, orgao_id = ?, ativo = 1 WHERE id = ?',
          [regra.nomePadrao, hash, 'orgao', orgaoId, existing[0].id]
        );
      }
      continue;
    }

    await execute(
      `INSERT INTO users (id, nome, email, senha, role, orgao_id, ativo)
       VALUES (?, ?, ?, ?, 'orgao', ?, 1)`,
      [randomUUID(), regra.nomePadrao, regra.padrao, hash, orgaoId]
    );
    console.log(`🏛️ Usuário de órgão semeado: ${regra.padrao} (${regra.sigla})`);
  }
};

const ensureSeedAdmin = async () => {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME || 'Administrador';

  if (!email || !password) return;

  const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  const hash = await bcrypt.hash(password, 12);

  if (existing.length) {
    await execute(
      'UPDATE users SET nome = ?, senha = ?, role = ?, ativo = 1 WHERE email = ?',
      [name, hash, 'admin', email]
    );
    console.log(`👤 Admin de desenvolvimento atualizado: ${email}`);
    return;
  }

  await execute(
    `INSERT INTO users (id, nome, email, senha, role, ativo)
     VALUES (?, ?, ?, ?, 'admin', 1)`,
    [randomUUID(), name, email, hash]
  );
  console.log(`👤 Admin de desenvolvimento criado: ${email}`);
};

const connectDatabase = async () => {
  const retries = Number(process.env.DB_CONNECT_RETRIES || 30);
  const delay = Number(process.env.DB_CONNECT_DELAY_MS || 2000);
  let lastError;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const connection = await getPool().getConnection();
      await connection.ping();
      connection.release();
      console.log(`✅ MySQL conectado em ${config.host}:${config.port}/${config.database}`);
      await ensureGoogleAuthColumns();
      await ensureAiSchema();
      await ensureOrgaoPermissionsSchema();
      await ensureSeedAdmin();
      await ensureSeedOrgaoUsers();
      return;
    } catch (err) {
      lastError = err;
      console.log(`⏳ Aguardando MySQL (${attempt}/${retries}): ${err.message}`);
      await sleep(delay);
    }
  }

  throw lastError;
};

module.exports = {
  getPool,
  execute,
  query,
  serialize,
  normalizeBool,
  connectDatabase,
  ensureOrgaoPermissionsSchema,
  sincronizarUsuariosExistentesComOrgaos,
  ensureSeedOrgaoUsers,
};
