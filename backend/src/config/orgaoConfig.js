// Categorias atendidas por cada órgão público (usado para migrar bancos criados antes da feature).
const DEFAULT_ORGAO_CATEGORIAS = {
  CELESC: ['iluminacao'],
  VISAN: ['esgoto'],
  SMAS: ['esgoto'],
  SIU: ['buraco', 'calcada', 'iluminacao'],
  DLU: ['lixo'],
  DTRANS: ['sinalizacao'],
  OUV: ['outro'],
};

const DEFAULT_ORGAO_CONTATO_EMAILS = {
  CELESC: 'energia@celesc.com.br',
  VISAN: 'saneamento@visan.sc.gov.br',
};

// Contas de demonstração criadas quando SEED_ORGAO_USERS=true.
const CONTAS_DEMO_ORGAOS = [
  { sigla: 'CELESC', email: 'energia@celesc.com.br', nome: 'Operador CELESC (Energia)' },
  { sigla: 'VISAN', email: 'saneamento@visan.sc.gov.br', nome: 'Operador VISAN (Saneamento)' },
  { sigla: 'SMAS', email: 'saneamento@videira.sc.gov.br', nome: 'Operador SMAS (Saneamento)' },
  { sigla: 'SIU', email: 'infraestrutura@videira.sc.gov.br', nome: 'Operador Infraestrutura Urbana' },
  { sigla: 'DLU', email: 'limpeza@videira.sc.gov.br', nome: 'Operador Limpeza Urbana' },
  { sigla: 'DTRANS', email: 'transito@videira.sc.gov.br', nome: 'Operador Trânsito' },
  { sigla: 'OUV', email: 'ouvidoria@videira.sc.gov.br', nome: 'Operador Ouvidoria' },
];

module.exports = { DEFAULT_ORGAO_CATEGORIAS, DEFAULT_ORGAO_CONTATO_EMAILS, CONTAS_DEMO_ORGAOS };
