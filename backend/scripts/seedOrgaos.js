// Semeia as contas de demonstração dos órgãos listadas em `orgaoConfig.js`.
// Uso: SEED_ORGAO_PASSWORD=123456 npm run seed:orgaos
require('dotenv').config();
process.env.SEED_ORGAO_USERS = 'true';
if (!process.env.SEED_ORGAO_PASSWORD) {
  process.env.SEED_ORGAO_PASSWORD = process.env.SEED_ADMIN_PASSWORD || '123456';
}

const db = require('../src/config/db');

const run = async () => {
  try {
    await db.connectDatabase();
    console.log('✅ Seed de usuários de órgãos públicos concluído.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro ao semear usuários de órgãos:', err.message);
    process.exit(1);
  }
};

run();
