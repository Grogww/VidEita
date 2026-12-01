// Configuração padrão de mapeamento entre órgãos públicos, categorias de ocorrências
// e e-mails específicos cadastrados na tabela `orgao_email_regras`.
//
// Como personalizar sem alterar código:
// Defina a variável de ambiente ORGAO_EMAIL_REGRAS_JSON com um array JSON, ex.:
// ORGAO_EMAIL_REGRAS_JSON='[{"sigla":"CELESC","tipo":"email","padrao":"equipe@celesc.com.br"}]'
// Também é possível inserir/atualizar registros diretamente na tabela `orgao_email_regras`.

const DEFAULT_ORGAO_CATEGORIAS = {
  // Energia / Infraestrutura elétrica
  CELESC: ['iluminacao'],
  // Saneamento (água e esgoto)
  VISAN: ['esgoto'],
  SMAS: ['esgoto'],
  // Infraestrutura urbana (vias, calçadas e iluminação municipal)
  SIU: ['buraco', 'calcada', 'iluminacao'],
  // Limpeza urbana
  DLU: ['lixo'],
  // Trânsito e sinalização
  DTRANS: ['sinalizacao'],
  // Ouvidoria (triagem / outros)
  OUV: ['outro'],
};

// E-mails específicos de demonstração / configuração inicial para cada órgão.
// Todos os e-mails são normalizados em minúsculas antes da comparação.
const DEFAULT_ORGAO_EMAIL_REGRAS = [
  {
    sigla: 'CELESC',
    tipo: 'email',
    padrao: 'energia@celesc.com.br',
    nomePadrao: 'Operador CELESC (Energia)',
  },
  {
    sigla: 'VISAN',
    tipo: 'email',
    padrao: 'saneamento@visan.sc.gov.br',
    nomePadrao: 'Operador VISAN (Saneamento)',
  },
  {
    sigla: 'SMAS',
    tipo: 'email',
    padrao: 'saneamento@videira.sc.gov.br',
    nomePadrao: 'Operador SMAS (Saneamento)',
  },
  {
    sigla: 'SIU',
    tipo: 'email',
    padrao: 'infraestrutura@videira.sc.gov.br',
    nomePadrao: 'Operador Infraestrutura Urbana',
  },
  {
    sigla: 'DLU',
    tipo: 'email',
    padrao: 'limpeza@videira.sc.gov.br',
    nomePadrao: 'Operador Limpeza Urbana',
  },
  {
    sigla: 'DTRANS',
    tipo: 'email',
    padrao: 'transito@videira.sc.gov.br',
    nomePadrao: 'Operador Trânsito',
  },
  {
    sigla: 'OUV',
    tipo: 'email',
    padrao: 'ouvidoria@videira.sc.gov.br',
    nomePadrao: 'Operador Ouvidoria',
  },
];

const DEFAULT_ORGAO_CONTATO_EMAILS = {
  CELESC: 'energia@celesc.com.br',
  VISAN: 'saneamento@visan.sc.gov.br',
};

const normalizarPadraoRegra = (tipo, padrao) => {
  const limpo = String(padrao || '').trim().toLowerCase();
  if (!limpo) return '';
  if (tipo === 'dominio') {
    return limpo.startsWith('@') ? limpo : `@${limpo}`;
  }
  return limpo;
};

const carregarRegrasExtrasEnv = (raw = process.env.ORGAO_EMAIL_REGRAS_JSON) => {
  if (!raw || !String(raw).trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        const tipo = item?.tipo === 'dominio' ? 'dominio' : 'email';
        const sigla = String(item?.sigla || '').trim().toUpperCase();
        const padrao = normalizarPadraoRegra(tipo, item?.padrao);
        if (!sigla || !padrao) return null;
        return {
          sigla,
          tipo,
          padrao,
          nomePadrao: item?.nomePadrao ? String(item.nomePadrao).trim() : `Operador ${sigla}`,
        };
      })
      .filter(Boolean);
  } catch (err) {
    console.warn(`⚠️ ORGAO_EMAIL_REGRAS_JSON inválido e ignorado: ${err.message}`);
    return [];
  }
};

const obterRegrasConfiguradas = () => {
  const porChave = new Map();
  for (const regra of [...DEFAULT_ORGAO_EMAIL_REGRAS, ...carregarRegrasExtrasEnv()]) {
    const tipo = regra.tipo === 'dominio' ? 'dominio' : 'email';
    const padrao = normalizarPadraoRegra(tipo, regra.padrao);
    if (!regra.sigla || !padrao) continue;
    porChave.set(`${tipo}:${padrao}`, {
      sigla: String(regra.sigla).trim().toUpperCase(),
      tipo,
      padrao,
      nomePadrao: regra.nomePadrao || `Operador ${regra.sigla}`,
    });
  }
  return Array.from(porChave.values());
};

module.exports = {
  DEFAULT_ORGAO_CATEGORIAS,
  DEFAULT_ORGAO_EMAIL_REGRAS,
  DEFAULT_ORGAO_CONTATO_EMAILS,
  normalizarPadraoRegra,
  carregarRegrasExtrasEnv,
  obterRegrasConfiguradas,
};
