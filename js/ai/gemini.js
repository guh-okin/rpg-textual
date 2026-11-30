import { Storage } from '../utils/storage.js';
import { Logger } from '../utils/helpers.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];
const ATTEMPT_TIMEOUT = 25000;
const TOTAL_TIMEOUT = 50000;
const MIN_INTERVAL = 1000;

export class AIError extends Error {
  constructor(code, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.detail = detail;
  }
}

export class GeminiClient {
  constructor(options = {}) {
    this.apiKey = options.apiKey || Storage.loadApiKey() || '';
    this.model = options.model || MODELS[0];
    this.maxTokens = options.maxTokens ?? 8192;
    this.systemPrompt = options.systemPrompt || '';
    this.requestCount = 0;
    this.lastRequestTime = 0;
  }

  /**
   * Define chave API
   * @param {string} key
   */
  setApiKey(key) {
    this.apiKey = key;
    Storage.saveApiKey(key);
  }

  /**
   * Verifica se tem chave API válida
   * @returns {boolean}
   */
  hasApiKey() {
    return !!this.apiKey && this.apiKey.length > 10;
  }

  /**
   * Constrói payload para API
   * @param {string} userPrompt
   * @param {Array} history
   * @returns {Object}
   */
  buildPayload(userPrompt, history = [], model = this.model) {
    const contents = [];

    history.slice(-6).forEach(entry => {
      if (!entry.action || !entry.narrative) return;
      contents.push({ role: 'user', parts: [{ text: `Ação do jogador: ${entry.action}` }] });
      contents.push({ role: 'model', parts: [{ text: JSON.stringify({ narrative: entry.narrative }) }] });
    });

    contents.push({ role: 'user', parts: [{ text: userPrompt }] });

    return {
      ...(this.systemPrompt && { systemInstruction: { parts: [{ text: this.systemPrompt }] } }),
      contents,
      generationConfig: {
        maxOutputTokens: this.maxTokens,
        responseMimeType: 'application/json',
        ...(!model.includes('lite') && { thinkingConfig: { thinkingLevel: 'low' } })
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' }
      ]
    };
  }

  /**
   * Envia o pedido, trocando de modelo quando um deles falha
   * @param {string} userPrompt
   * @param {Array} history
   * @param {Function} onProgress
   * @returns {Promise<Object>}
   */
  async request(userPrompt, history = [], onProgress) {
    if (!this.hasApiKey()) throw new AIError('API_KEY_MISSING');

    const wait = MIN_INTERVAL - (Date.now() - this.lastRequestTime);
    if (wait > 0) await this.sleep(wait);

    const queue = [this.model, ...MODELS.filter(m => m !== this.model)];
    const deadline = Date.now() + TOTAL_TIMEOUT;
    const failures = [];
    let lastError = null;

    for (const [index, model] of queue.entries()) {
      const remaining = deadline - Date.now();
      if (remaining < 3000) break;
      onProgress?.(model, index + 1);

      try {
        const result = await this.attempt(model, userPrompt, history, Math.min(ATTEMPT_TIMEOUT, remaining));
        this.model = model;
        return { ...result, model };
      } catch (error) {
        lastError = error;
        failures.push(`${model} → ${error.message}`);
        Logger.warn('Gemini falhou:', failures[failures.length - 1]);
        if (error.code === 'INVALID_API_KEY') break;
        if (error.code === 'NETWORK_ERROR' && failures.length >= 2) break;
      }
    }

    const finalError = new AIError(lastError?.code || 'TIMEOUT', lastError?.detail);
    finalError.failures = failures;
    throw finalError;
  }

  async attempt(model, userPrompt, history, timeout) {
    this.lastRequestTime = Date.now();
    this.requestCount++;

    let response, data;
    try {
      response = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(this.buildPayload(userPrompt, history, model)),
        signal: AbortSignal.timeout(timeout)
      });
      data = await response.json().catch(error => {
        if (error.name === 'TimeoutError') throw error;
        return {};
      });
    } catch (error) {
      if (error.name === 'TimeoutError') {
        throw new AIError('TIMEOUT', `sem resposta em ${Math.round(timeout / 1000)}s`);
      }
      throw new AIError('NETWORK_ERROR', error.message);
    }

    if (!response.ok) {
      const message = String(data.error?.message || 'sem detalhes').split(this.apiKey).join('***').slice(0, 220);
      const detail = `HTTP ${response.status} - ${message}`;
      const badKey = response.status === 401 || response.status === 403 ||
        (response.status === 400 && /api[ _]key/i.test(message));

      if (badKey) throw new AIError('INVALID_API_KEY', detail);
      if (response.status === 400) throw new AIError('INVALID_REQUEST', detail);
      if (response.status === 404) throw new AIError('MODEL_NOT_FOUND', detail);
      if (response.status === 429) throw new AIError('RATE_LIMITED', detail);
      if (response.status >= 500) throw new AIError('SERVER_ERROR', detail);
      throw new AIError('API_ERROR', detail);
    }

    return this.parseResponse(data);
  }

  /**
   * Parseia resposta da API
   * @param {Object} data
   * @returns {Object}
   */
  parseResponse(data) {
    try {
      const candidate = data.candidates?.[0];
      if (!candidate) {
        throw new Error('NO_CANDIDATE');
      }

      if (candidate.finishReason === 'SAFETY') {
        throw new Error('SAFETY_FILTERED');
      }

      const text = candidate.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
      if (!text) {
        throw new Error('EMPTY_RESPONSE');
      }

      return {
        text,
        usage: data.usageMetadata,
        finishReason: candidate.finishReason
      };

    } catch (error) {
      Logger.error('Erro ao parsear resposta Gemini:', error);
      throw new AIError('PARSE_ERROR', error.message);
    }
  }

  /**
   * Gera narrativa (método principal)
   * @param {string} prompt
   * @param {Array} history
   * @param {Function} onProgress
   * @returns {Promise<string>}
   */
  async generate(prompt, history = [], onProgress) {
    const result = await this.request(prompt, history, onProgress);
    return result.text;
  }

  /**
   * Sleep helper
   * @param {number} ms
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Obtém estatísticas de uso
   * @returns {Object}
   */
  getStats() {
    return {
      requestCount: this.requestCount,
      model: this.model,
      hasApiKey: this.hasApiKey()
    };
  }
}

export class LocalFallback {
  constructor() {
    this.used = [];
    this.sceneTemplates = {
      opening: [
        "A neblina densa envolve as ruas de Arkham enquanto você para diante da Universidade Miskatonic. A carta no seu bolso, selada com cera vermelha e sem remetente, fala de desaparecimentos que ninguém quer investigar. Uma única janela da biblioteca continua acesa."
      ],
      exploration: [
        "Você examina o local com cuidado. Poças de algo viscoso marcam o chão. Símbolos antigos pulsam fracamente nas paredes.",
        "O cheiro de sal e decomposição enche o ar. Estátuas de criaturas impossíveis observam seu progresso.",
        "Páginas rasgadas de um diário jazem espalhadas. A caligrafia trêmula fala de 'Eles que vieram das estrelas'.",
        "Uma lamparina balança sozinha numa viela sem vento. Quando você se aproxima, os passos atrás de você param.",
        "A rua termina num portão de ferro enferrujado. Do outro lado, alguém deixou pegadas molhadas que vêm do rio.",
        "Num sebo ainda aberto, o velho atrás do balcão finge não ouvir o seu nome, mas suas mãos tremem."
      ],
      success: [
        "Sua atenção é recompensada: sob uma tábua solta há vestígios de uma cerimônia recente. As cinzas ainda estão quentes.",
        "Você liga os pontos. Os símbolos correspondem a trechos de um tomo proibido guardado em Miskatonic.",
        "Pistas apontam para um culto que opera nas sombras da cidade há gerações. Um nome se repete nos registros."
      ],
      failure: [
        "Você perde um detalhe importante, e a sensação de estar sendo observado só aumenta.",
        "O rastro esfria. Em algum lugar acima, algo arranha o telhado e depois se cala.",
        "Nada faz sentido. Quanto mais você olha, mais os ângulos do lugar parecem errados."
      ],
      combat: [
        "Um vulto se destaca das sombras e avança. Não há tempo para fugir sem lutar por isso."
      ]
    };
    this.lore = ['culto_antigo', 'diario_desaparecido', 'simbolo_ancestral', 'necronomicon_pagina'];
  }

  /**
   * Gera resposta baseada em templates
   * @param {string} kind
   * @param {Object} gameState
   * @param {Object} info
   * @returns {Promise<string>}
   */
  async generate(kind, gameState, info = {}) {
    await new Promise(r => setTimeout(r, 250));

    const opening = kind === 'opening';
    const worldChanges = {};
    let combatTrigger = null;
    let group = opening ? 'opening' : 'exploration';

    if (info.success === true) {
      group = 'success';
      const unknown = this.lore.filter(l => !gameState.world.discoveredLore.includes(l));
      if (unknown.length && Math.random() < 0.6) {
        worldChanges.discoveredLore = [this.randomChoice(unknown)];
        worldChanges.xp = 20;
      }
    } else if (info.success === false) {
      group = 'failure';
      worldChanges.sanidade = -(1 + Math.floor(Math.random() * 3));
      worldChanges.estresse = 3;
    }

    if (!opening && gameState.meta.turnCount >= 2 && Math.random() < (info.success === false ? 0.35 : 0.1)) {
      group = 'combat';
      const [enemyId, enemyName] = this.randomChoice([
        ['cultist', 'Cultista Encapuzado'], ['deep_one_hybrid', 'Híbrido de Innsmouth']
      ]);
      combatTrigger = { enemyId, enemyName, initiative: 'player' };
    }

    return JSON.stringify({
      narrative: this.pick(group),
      choices: this.generateChoices(),
      worldChanges,
      combatTrigger
    });
  }

  pick(group) {
    const all = this.sceneTemplates[group];
    const fresh = all.filter(t => !this.used.includes(t));
    const text = this.randomChoice(fresh.length ? fresh : all);
    this.used = [...this.used, text].slice(-5);
    return text;
  }

  generateChoices() {
    const pool = [
      { id: 'investigate', text: 'Investigar pistas no local', test: 'investigation', difficulty: 12 },
      { id: 'observe', text: 'Observar os arredores', test: 'perception', difficulty: 10 },
      { id: 'sneak', text: 'Prosseguir pelas sombras', test: 'stealth', difficulty: 10 },
      { id: 'ask', text: 'Procurar alguém que saiba de algo', test: 'persuasion', difficulty: 12 },
      { id: 'records', text: 'Consultar registros antigos', test: 'history', difficulty: 12 },
      { id: 'symbols', text: 'Decifrar símbolos estranhos', test: 'occultism', difficulty: 13 }
    ];
    const picked = pool.sort(() => Math.random() - 0.5).slice(0, 3);
    return [...picked, { id: 'rest', text: 'Descansar e recuperar a compostura', action: 'rest' }];
  }

  randomChoice(array) {
    return array[Math.floor(Math.random() * array.length)];
  }
}

export function describeAIError(error) {
  if (error.code === 'INVALID_API_KEY' && /ACCESS_TOKEN_TYPE_UNSUPPORTED|authentication credential/i.test(error.detail)) {
    return 'o Google não aceitou este tipo de chave';
  }
  return {
    INVALID_API_KEY: 'a chave API foi recusada',
    INVALID_REQUEST: 'o Google recusou o pedido',
    RATE_LIMITED: 'limite de uso gratuito atingido',
    MODEL_NOT_FOUND: 'modelo de IA indisponível',
    SERVER_ERROR: 'os servidores do Google estão sobrecarregados ou com falha',
    TIMEOUT: 'a IA demorou demais para responder',
    NETWORK_ERROR: 'não foi possível conectar (internet, bloqueador ou antivírus)',
    PARSE_ERROR: 'a IA devolveu uma resposta vazia ou bloqueada'
  }[error.code] || 'erro inesperado';
}

export default GeminiClient;