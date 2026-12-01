// Atualiza retroativamente a categorização (role/orgao_id) dos usuários já existentes
// no banco com base nas regras ativas da tabela `orgao_email_regras`.
// Uso: npm run sync:orgaos
require('dotenv').config();
const db = require('../src/config/db');
const { sincronizarTodosUsuarios } = require('../src/services/orgaoPermissionService');

const run = async () => {
  try {
    await db.connectDatabase();
    const resumo = await sincronizarTodosUsuarios();
    console.log('✅ Sincronização concluída:', resumo);
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro ao sincronizar usuários de órgãos:', err.message);
    process.exit(1);
  }
};

run();
