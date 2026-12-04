const { GoogleGenAI } = require('@google/genai');
const { SYSTEM_PROMPT, USER_PROMPT, RESPONSE_SCHEMA, CONFIG_GERACAO } = require('./analysisPrompt');

const MOTIVOS_DE_SEGURANCA = new Set([
  'SAFETY',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
]);

// Só falhas temporárias do servidor. O 429 fica de fora: repetir não recupera cota esgotada.
const NOVAS_TENTATIVAS = { attempts: 3, initialDelay: 1, httpStatusCodes: [500, 503, 504] };

class GeminiClient {
  constructor({
    apiKey = process.env.GEMINI_API_KEY,
    modelo = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    timeoutMs = Number(process.env.GEMINI_TIMEOUT_MS || 40000),
    sdk = null,
  } = {}) {
    this.apiKey = apiKey;
    this.modelo = modelo;
    this.timeoutMs = timeoutMs;
    this.sdk = sdk;
  }

  estaConfigurado() {
    return Boolean(this.apiKey);
  }

  obterSdk() {
    if (!this.sdk) this.sdk = new GoogleGenAI({ apiKey: this.apiKey });
    return this.sdk;
  }

  montarRequisicao(buffer, mimeType, timeoutMs = this.timeoutMs) {
    return {
      model: this.modelo,
      contents: [
        { inlineData: { data: buffer.toString('base64'), mimeType } },
        USER_PROMPT,
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: 'application/json',
        responseJsonSchema: RESPONSE_SCHEMA,
        ...CONFIG_GERACAO,
        httpOptions: { retryOptions: NOVAS_TENTATIVAS },
        // Vale para todas as tentativas somadas.
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    };
  }

  async analisar(buffer, mimeType) {
    const response = await this.obterSdk().models.generateContent(this.montarRequisicao(buffer, mimeType));

    const motivoBloqueio = response.promptFeedback?.blockReason;
    const motivoFim = response.candidates?.[0]?.finishReason;
    const motivoSeguranca = [motivoBloqueio, motivoFim].find((m) => MOTIVOS_DE_SEGURANCA.has(m));

    if (motivoSeguranca) {
      return { bloqueioSeguranca: true, motivoSeguranca, dados: null };
    }

    return {
      bloqueioSeguranca: false,
      motivoSeguranca: null,
      dados: JSON.parse(response.text),
      uso: response.usageMetadata ?? null,
    };
  }
}

module.exports = GeminiClient;
