import { Logger } from '../utils/helpers.js';

const RESPONSE_SCHEMA = {
  narrative: { type: 'string', required: true },
  choices: { type: 'array', required: true, minItems: 1, maxItems: 5 },
  worldChanges: { type: 'object', required: false, default: {} },
  combatTrigger: { type: ['object', 'null'], required: false, default: null }
};

const CHOICE_SCHEMA = {
  id: { type: 'string', required: true, pattern: '^[a-z_][a-z0-9_]*$' },
  text: { type: 'string', required: true, minLength: 1, maxLength: 100 },
  test: { type: 'string', required: false, enum: [
    'investigation', 'occultism', 'medicine', 'stealth', 'willpower',
    'persuasion', 'perception', 'athletics', 'acrobatics', 'survival',
    'history', 'nature', 'religion', 'arcana', 'intimidation', 'deception',
    'insight', 'sleightOfHand', 'performance'
  ]},
  difficulty: { type: 'number', required: false, minimum: 5, maximum: 30 },
  action: { type: 'string', required: false, enum: ['combat', 'ritual', 'flee', 'rest', 'use_item'] }
};

export class AIParser {
  constructor(options = {}) {
    this.strictMode = options.strictMode ?? false;
    this.maxRetries = options.maxRetries ?? 2;
    this.fallbackParser = new FallbackParser();
  }

  /**
   * Parseia resposta bruta da IA
   * @param {string} rawResponse
   * @param {Object} context
   * @returns {Promise<Object>}
   */
  async parse(rawResponse, context = {}) {
    let parsed = null;
    let attempts = 0;

    while (attempts <= this.maxRetries) {
      try {
        parsed = this.extractJSON(rawResponse);
        parsed = this.validateAndNormalize(parsed);
        return parsed;
      } catch (error) {
        attempts++;
        Logger.warn(`Parse falhou (tentativa ${attempts}/${this.maxRetries + 1}):`, error.message);

        if (attempts <= this.maxRetries) {
          rawResponse = this.attemptFix(rawResponse, error);
        }
      }
    }

    Logger.info('Usando fallback parser');
    return this.fallbackParser.parse(rawResponse, context);
  }

  /**
   * Extrai JSON da resposta (pode vir com texto extra)
   * @param {string} text
   * @returns {Object}
   */
  extractJSON(text) {
    if (!text || typeof text !== 'string') {
      throw new Error('Resposta vazia ou inválida');
    }

    try {
      return JSON.parse(text);
    } catch (e) {
      const jsonMatch = this.findJSONInText(text);
      if (jsonMatch) {
        return JSON.parse(jsonMatch);
      }
      throw new Error('Nenhum JSON válido encontrado na resposta');
    }
  }

  /**
   * Encontra JSON no texto usando heurísticas
   * @param {string} text
   * @returns {string|null}
   */
  findJSONInText(text) {
    const codeBlockMatch = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (codeBlockMatch) return codeBlockMatch[1];

    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const candidate = text.slice(firstBrace, lastBrace + 1);
      try {
        JSON.parse(candidate);
        return candidate;
      } catch (e) {
      }
    }

    const objects = this.extractAllJSONObjects(text);
    if (objects.length > 0) {
      const withNarrative = objects.filter(o => o.narrative);
      return JSON.stringify(withNarrative[0] || objects[0]);
    }

    return null;
  }

  /**
   * Extrai todos objetos JSON válidos do texto
   * @param {string} text
   * @returns {Array}
   */
  extractAllJSONObjects(text) {
    const objects = [];
    let depth = 0;
    let start = -1;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '{') {
        if (depth === 0) start = i;
        depth++;
      } else if (char === '}') {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start !== -1) {
            const candidate = text.slice(start, i + 1);
            try {
              objects.push(JSON.parse(candidate));
            } catch (e) {
            }
            start = -1;
          }
        }
      }
    }
    return objects;
  }

  /**
   * Valida e normaliza resposta parseada
   * @param {Object} parsed
   * @returns {Object}
   */
  validateAndNormalize(parsed) {
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Resposta não é um objeto');
    }

    if (!parsed.narrative || typeof parsed.narrative !== 'string') {
      throw new Error('Campo "narrative" ausente ou inválido');
    }
    parsed.narrative = parsed.narrative.trim();

    if (!Array.isArray(parsed.choices) || parsed.choices.length === 0) {
      throw new Error('Campo "choices" ausente, vazio ou não é array');
    }
    parsed.choices = parsed.choices
      .filter(c => c && typeof c === 'object')
      .map((c, i) => this.normalizeChoice(c, i))
      .filter(c => c !== null);

    if (parsed.choices.length === 0) {
      throw new Error('Nenhuma escolha válida após normalização');
    }

    parsed.worldChanges = parsed.worldChanges || {};
    parsed.worldChanges = this.normalizeWorldChanges(parsed.worldChanges);

    parsed.combatTrigger = parsed.combatTrigger || null;
    if (parsed.combatTrigger) {
      parsed.combatTrigger = this.normalizeCombatTrigger(parsed.combatTrigger);
    }

    parsed._parsedAt = Date.now();
    parsed._originalLength = JSON.stringify(parsed).length;

    return parsed;
  }

  /**
   * Normaliza uma escolha
   * @param {Object} choice
   * @param {number} index
   * @returns {Object|null}
   */
  normalizeChoice(choice, index) {
    const id = choice.id || `choice_${index}`;
    const text = choice.text || choice.label || choice.description || `Opção ${index + 1}`;

    if (!text || text.trim().length === 0) return null;

    const normalized = {
      id: String(id).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      text: String(text).trim()
    };

    if (choice.test && CHOICE_SCHEMA.test.enum.includes(choice.test)) {
      normalized.test = choice.test;
      normalized.difficulty = Math.floor(Number(choice.difficulty)) || 12;
      if (normalized.difficulty < 5) normalized.difficulty = 5;
      if (normalized.difficulty > 30) normalized.difficulty = 30;
    }

    if (choice.action && CHOICE_SCHEMA.action.enum.includes(choice.action)) {
      normalized.action = choice.action;
    }

    return normalized;
  }

  /**
   * Normaliza worldChanges
   * @param {Object} changes
   * @returns {Object}
   */
  normalizeWorldChanges(changes) {
    const normalized = {};

    ['sanidade', 'hp', 'stress', 'estresse', 'xp'].forEach(key => {
      const value = changes[key] ?? changes[key === 'stress' ? 'estresse' : key];
      if (value !== undefined && value !== null) {
        const num = Number(value);
        if (!isNaN(num)) {
          normalized[key === 'stress' ? 'estresse' : key] = Math.floor(num);
        }
      }
    });

    ['discoveredLore', 'conditions', 'inventory', 'removedItems'].forEach(key => {
      if (Array.isArray(changes[key])) {
        normalized[key] = changes[key].filter(v => v && typeof v === 'string');
      }
    });

    ['location', 'timeOfDay', 'endingType'].forEach(key => {
      if (typeof changes[key] === 'string') {
        normalized[key] = changes[key].trim();
      }
    });

    ['combatVictory', 'playerDown', 'breakdown', 'gameEnd'].forEach(key => {
      if (typeof changes[key] === 'boolean') {
        normalized[key] = changes[key];
      }
    });

    return normalized;
  }

  /**
   * Normaliza combatTrigger
   * @param {Object} trigger
   * @returns {Object}
   */
  normalizeCombatTrigger(trigger) {
    if (!trigger || typeof trigger !== 'object') return null;

    return {
      enemyId: String(trigger.enemyId || '').trim() || 'unknown_enemy',
      enemyName: String(trigger.enemyName || 'Entidade Desconhecida').trim(),
      enemyStats: trigger.enemyStats || {},
      initiative: trigger.initiative === 'enemy' ? 'enemy' : 'player',
      distance: trigger.distance || 'melee'
    };
  }

  /**
   * Tenta corrigir problemas comuns na resposta
   * @param {string} raw
   * @param {Error} error
   * @returns {string}
   */
  attemptFix(raw, error) {
    let fixed = raw;

    fixed = fixed.replace(/```(?:json)?\s*/g, '').replace(/```\s*$/g, '');

    fixed = fixed.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");

    fixed = fixed.replace(/,\s*([}\]])/g, '$1');

    if (error.message.includes('narrative')) {
      const textMatch = fixed.match(/"narrative"\s*:\s*"([^"]+)"/);
      if (textMatch) {
        fixed = fixed.replace(/"narrative"\s*:\s*"[^"]*"/, `"narrative": "${textMatch[1].replace(/"/g, '\\"')}"`);
      }
    }

    if (error.message.includes('choices')) {
      if (!fixed.includes('"choices"')) {
        fixed = fixed.replace('}', ',"choices":[{"id":"continue","text":"Continuar"}]}');
      }
    }

    return fixed;
  }
}

class FallbackParser {
  parse(text, context = {}) {
    Logger.info('FallbackParser: extraindo do texto livre');

    const narrative = this.extractNarrative(text) || 'A névoa obscurece sua visão. Algo espera nas sombras.';
    const choices = this.extractChoices(text, context) || this.defaultChoices(context);
    const worldChanges = this.extractWorldChanges(text);
    const combatTrigger = this.extractCombatTrigger(text, context);

    return {
      narrative,
      choices,
      worldChanges,
      combatTrigger,
      _fallback: true,
      _parsedAt: Date.now()
    };
  }

  extractNarrative(text) {
    const jsonMatch = text.match(/"narrative"\s*:\s*"([^"]+)"/);
    if (jsonMatch) return jsonMatch[1].replace(/\\"/g, '"');

    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 30);
    if (sentences.length > 0) return sentences[0].trim() + '.';

    return null;
  }

  extractChoices(text, context) {
    const choicesMatch = text.match(/"choices"\s*:\s*(\[[\s\S]*?\])/);
    if (choicesMatch) {
      try {
        const choices = JSON.parse(choicesMatch[1]);
        return choices
          .filter(c => c && c.text)
          .map((c, i) => ({
            id: c.id || `choice_${i}`,
            text: c.text,
            test: c.test,
            difficulty: c.difficulty,
            action: c.action
          }))
          .slice(0, 4);
      } catch (e) {
      }
    }

    const actionLines = text.split('\n')
      .map(l => l.trim())
      .filter(l => /^( 조사| examine| atacar| fugir| investigar| prosseguir| olhar| pegar| usar| falar| esperar| descansar)/i.test(l))
      .slice(0, 4);

    if (actionLines.length > 0) {
      return actionLines.map((line, i) => ({
        id: `choice_${i}`,
        text: line.replace(/^[-*•]\s*/, '').trim()
      }));
    }

    return null;
  }

  defaultChoices(context) {
    const inCombat = context?.inCombat;
    const hasThreats = context?.hasThreats;

    if (inCombat) {
      return [
        { id: 'attack', text: 'Atacar', action: 'combat' },
        { id: 'defend', text: 'Defender-se', test: 'athletics', difficulty: 12 },
        { id: 'flee', text: 'Tentar fugir', test: 'stealth', difficulty: 14 }
      ];
    }

    if (hasThreats) {
      return [
        { id: 'investigate', text: 'Investigar com cautela', test: 'investigation', difficulty: 12 },
        { id: 'combat', text: 'Enfrentar a ameaça', action: 'combat' },
        { id: 'flee', text: 'Recuar para as sombras', test: 'stealth', difficulty: 10 }
      ];
    }

    return [
      { id: 'explore', text: 'Explorar a área', test: 'perception', difficulty: 10 },
      { id: 'investigate', text: 'Investigar pistas', test: 'investigation', difficulty: 12 },
      { id: 'move_on', text: 'Prosseguir', test: 'stealth', difficulty: 8 }
    ];
  }

  extractWorldChanges(text) {
    const changes = {};

    const sanMatch = text.match(/(?:sanidade|SAN)\s*[+-]\s*(\d+)/i);
    if (sanMatch) changes.sanidade = parseInt(sanMatch[1]) * (text.includes('-') ? -1 : 1);

    const hpMatch = text.match(/(?:HP|vida)\s*[+-]\s*(\d+)/i);
    if (hpMatch) changes.hp = parseInt(hpMatch[1]) * (text.includes('-') ? -1 : 1);

    const stressMatch = text.match(/(?:estresse|stress)\s*[+-]\s*(\d+)/i);
    if (stressMatch) changes.estresse = parseInt(stressMatch[1]) * (text.includes('-') ? -1 : 1);

    return changes;
  }

  extractCombatTrigger(text, context) {
    if (context?.inCombat) return null;

    const enemyPatterns = [
      /(?:surge|aparece|emerge|sai)\s+(?:das?\s+)?(?:sombras?|névoa|escuridão)\s+([^.]+)/i,
      /(?:um|uma)\s+([^.]+?)\s+(?:bloqueia|ataca|investe|surge)/i
    ];

    for (const pattern of enemyPatterns) {
      const match = text.match(pattern);
      if (match) {
        return {
          enemyId: 'unknown_' + Date.now(),
          enemyName: match[1].trim().slice(0, 50),
          enemyStats: {},
          initiative: 'enemy',
          distance: 'melee'
        };
      }
    }

    return null;
  }
}

export function validateResponse(response) {
  const errors = [];

  if (!response.narrative || typeof response.narrative !== 'string') {
    errors.push('narrative: obrigatório, string');
  }

  if (!Array.isArray(response.choices) || response.choices.length === 0) {
    errors.push('choices: obrigatório, array não vazio');
  } else {
    response.choices.forEach((c, i) => {
      if (!c.id || typeof c.id !== 'string') errors.push(`choices[${i}].id: obrigatório`);
      if (!c.text || typeof c.text !== 'string') errors.push(`choices[${i}].text: obrigatório`);
      if (c.test && !CHOICE_SCHEMA.test.enum.includes(c.test)) {
        errors.push(`choices[${i}].test: valor inválido "${c.test}"`);
      }
      if (c.difficulty && (c.difficulty < 5 || c.difficulty > 30)) {
        errors.push(`choices[${i}].difficulty: deve ser 5-30`);
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function createEmptyResponse(reason = 'Resposta vazia') {
  return {
    narrative: `*Sistema: ${reason}*`,
    choices: [{ id: 'continue', text: 'Continuar' }],
    worldChanges: {},
    combatTrigger: null,
    _error: true,
    _reason: reason
  };
}

export default AIParser;