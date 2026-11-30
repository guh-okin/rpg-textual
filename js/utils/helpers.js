/**
 * Utilitários Gerais
 * Funções auxiliares para formatação, DOM, tempo, etc.
 */

/** Nomes das perícias exibidos ao jogador */
export const SKILL_LABELS = {
  investigation: 'Investigação', occultism: 'Ocultismo', medicine: 'Medicina', stealth: 'Furtividade',
  willpower: 'Vontade', persuasion: 'Persuasão', perception: 'Percepção', athletics: 'Atletismo',
  acrobatics: 'Acrobacia', survival: 'Sobrevivência', history: 'História', nature: 'Natureza',
  religion: 'Religião', arcana: 'Arcanismo', intimidation: 'Intimidação', deception: 'Enganação',
  insight: 'Intuição', sleightOfHand: 'Prestidigitação', performance: 'Atuação'
};

/**
 * Formata número com separador de milhares
 * @param {number} num
 * @returns {string}
 */
export function formatNumber(num) {
  return new Intl.NumberFormat('pt-BR').format(num);
}

/**
 * Formata tempo em ms para string legível
 * @param {number} ms - Milissegundos
 * @returns {string}
 */
export function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

/**
 * Formata timestamp para data/hora legível
 * @param {number} timestamp - Unix timestamp
 * @param {Object} options - Opções do Intl.DateTimeFormat
 * @returns {string}
 */
export function formatDate(timestamp, options = {}) {
  const defaultOptions = {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...options
  };
  return new Intl.DateTimeFormat('pt-BR', defaultOptions).format(new Date(timestamp));
}

/**
 * Gera ID único
 * @param {string} prefix - Prefixo opcional
 * @returns {string}
 */
export function generateId(prefix = '') {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substr(2, 9);
  return `${prefix}${timestamp}_${random}`;
}

/**
 * Debounce function
 * @param {Function} fn
 * @param {number} delay
 * @returns {Function}
 */
export function debounce(fn, delay) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Throttle function
 * @param {Function} fn
 * @param {number} limit
 * @returns {Function}
 */
export function throttle(fn, limit) {
  let inThrottle;
  return (...args) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

/**
 * Clampa valor entre min e max
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Interpolação linear
 * @param {number} start
 * @param {number} end
 * @param {number} t (0-1)
 * @returns {number}
 */
export function lerp(start, end, t) {
  return start + (end - start) * clamp(t, 0, 1);
}

/**
 * Mapeia valor de uma faixa para outra
 * @param {number} value
 * @param {number} inMin
 * @param {number} inMax
 * @param {number} outMin
 * @param {number} outMax
 * @returns {number}
 */
export function mapRange(value, inMin, inMax, outMin, outMax) {
  return outMin + (outMax - outMin) * ((value - inMin) / (inMax - inMin));
}

/**
 * Capitaliza primeira letra
 * @param {string} str
 * @returns {string}
 */
export function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Converte para Title Case
 * @param {string} str
 * @returns {string}
 */
export function toTitleCase(str) {
  if (!str) return '';
  return str.replace(/\w\S*/g, txt =>
    txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase()
  );
}

/**
 * Trunca string com elipse
 * @param {string} str
 * @param {number} maxLength
 * @returns {string}
 */
export function truncate(str, maxLength) {
  if (!str || str.length <= maxLength) return str;
  return str.slice(0, maxLength - 1) + '…';
}

/**
 * Remove acentos/diacríticos
 * @param {string} str
 * @returns {string}
 */
export function removeAccents(str) {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Sanitiza HTML (básico)
 * @param {string} str
 * @returns {string}
 */
export function sanitizeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Cria elemento DOM com atributos e filhos
 * @param {string} tag
 * @param {Object} attributes
 * @param {Array|string|Node} children
 * @returns {HTMLElement}
 */
export function createElement(tag, attributes = {}, children = []) {
  const element = document.createElement(tag);

  Object.entries(attributes).forEach(([key, value]) => {
    if (key === 'class') {
      element.className = value;
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(element.style, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset' && typeof value === 'object') {
      Object.entries(value).forEach(([k, v]) => {
        element.dataset[k] = v;
      });
    } else {
      element.setAttribute(key, value);
    }
  });

  const childArray = Array.isArray(children) ? children : [children];
  childArray.forEach(child => {
    if (child instanceof Node) {
      element.appendChild(child);
    } else if (typeof child === 'string') {
      element.appendChild(document.createTextNode(child));
    }
  });

  return element;
}

/**
 * Query selector com fallback para document
 * @param {string} selector
 * @param {Element|Document} context
 * @returns {Element|null}
 */
export function $(selector, context = document) {
  return context.querySelector(selector);
}

/**
 * Query selector all com fallback para document
 * @param {string} selector
 * @param {Element|Document} context
 * @returns {NodeList}
 */
export function $$(selector, context = document) {
  return context.querySelectorAll(selector);
}

/**
 * Adiciona múltiplas classes
 * @param {Element} element
 * @param {...string} classes
 */
export function addClass(element, ...classes) {
  element.classList.add(...classes);
}

/**
 * Remove múltiplas classes
 * @param {Element} element
 * @param {...string} classes
 */
export function removeClass(element, ...classes) {
  element.classList.remove(...classes);
}

/**
 * Toggle múltiplas classes
 * @param {Element} element
 * @param {...string} classes
 */
export function toggleClass(element, ...classes) {
  classes.forEach(cls => element.classList.toggle(cls));
}

/**
 * Verifica se elemento tem classe
 * @param {Element} element
 * @param {string} className
 * @returns {boolean}
 */
export function hasClass(element, className) {
  return element.classList.contains(className);
}

/**
 * Define atributos de forma segura
 * @param {Element} element
 * @param {Object} attributes
 */
export function setAttributes(element, attributes) {
  Object.entries(attributes).forEach(([key, value]) => {
    if (value === null || value === undefined) {
      element.removeAttribute(key);
    } else {
      element.setAttribute(key, value);
    }
  });
}

/**
 * Aguarda próxima frame de animação
 * @returns {Promise}
 */
export function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(resolve));
}

/**
 * Aguarda tempo especificado
 * @param {number} ms
 * @returns {Promise}
 */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Deep clone objeto
 * @param {Object} obj
 * @returns {Object}
 */
export function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return new Date(obj);
  if (obj instanceof Array) return obj.map(item => deepClone(item));
  if (obj instanceof Object) {
    const clone = {};
    Object.keys(obj).forEach(key => {
      clone[key] = deepClone(obj[key]);
    });
    return clone;
  }
}

/**
 * Merge profundo de objetos
 * @param {Object} target
 * @param {...Object} sources
 * @returns {Object}
 */
export function deepMerge(target, ...sources) {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    Object.keys(source).forEach(key => {
      if (isObject(source[key])) {
        if (!target[key]) Object.assign(target, { [key]: {} });
        deepMerge(target[key], source[key]);
      } else {
        Object.assign(target, { [key]: source[key] });
      }
    });
  }

  return deepMerge(target, ...sources);
}

function isObject(item) {
  return item && typeof item === 'object' && !Array.isArray(item);
}

/**
 * Formata modificador de atributo (+2, -1, etc.)
 * @param {number} value - Valor do atributo (3-18)
 * @returns {string}
 */
export function formatModifier(value) {
  const mod = Math.floor((value - 10) / 2);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

/**
 * Calcula modificador de atributo
 * @param {number} value
 * @returns {number}
 */
export function calculateModifier(value) {
  return Math.floor((value - 10) / 2);
}

/**
 * Obtém cor baseada em porcentagem (verde->amarelo->vermelho)
 * @param {number} percent - 0 a 100
 * @returns {string} CSS color
 */
export function getHealthColor(percent) {
  if (percent >= 75) return 'var(--sanity-high)';
  if (percent >= 50) return 'var(--sanity-mid)';
  if (percent >= 25) return 'var(--sanity-low)';
  return 'var(--sanity-critical)';
}

/**
 * Obtém classe CSS para nível de sanidade
 * @param {number} current
 * @param {number} max
 * @returns {string}
 */
export function getSanityClass(current, max) {
  const percent = (current / max) * 100;
  if (percent >= 75) return 'high';
  if (percent >= 50) return 'mid';
  if (percent >= 25) return 'low';
  return 'critical';
}

/**
 * Formata duração de efeito
 * @param {number} turns - Turnos restantes
 * @returns {string}
 */
export function formatDuration(turns) {
  if (turns <= 0) return 'Expirado';
  if (turns === 1) return '1 turno';
  return `${turns} turnos`;
}

/**
 * Gera cor aleatória temática
 * @returns {string}
 */
export function randomThemeColor() {
  const colors = [
    'var(--accent-blood-glow)',
    'var(--accent-eldritch-glow)',
    'var(--accent-madness-glow)',
    'var(--sanity-mid-glow)',
    'var(--xp-color-glow)'
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

/**
 * Copia texto para clipboard
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    console.error('Erro ao copiar:', error);
    return false;
  }
}

/**
 * Detecta se é dispositivo móvel
 * @returns {boolean}
 */
export function isMobile() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
         (window.innerWidth <= 768);
}

/**
 * Detecta preferência de movimento reduzido
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Detecta preferência de tema escuro
 * @returns {boolean}
 */
export function prefersDarkTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Obtém variável CSS computada
 * @param {string} varName - Nome da variável (ex: '--bg-deep')
 * @param {Element} element - Elemento de referência
 * @returns {string}
 */
export function getCSSVar(varName, element = document.documentElement) {
  return getComputedStyle(element).getPropertyValue(varName).trim();
}

/**
 * Define variável CSS
 * @param {string} varName
 * @param {string} value
 * @param {Element} element
 */
export function setCSSVar(varName, value, element = document.documentElement) {
  element.style.setProperty(varName, value);
}

/**
 * Logger com níveis
 */
export const Logger = {
  debug: false,

  log(...args) {
    if (this.debug) console.log('[DEBUG]', ...args);
  },

  info(...args) {
    console.info('[INFO]', ...args);
  },

  warn(...args) {
    console.warn('[WARN]', ...args);
  },

  error(...args) {
    console.error('[ERROR]', ...args);
  },

  setDebug(enabled) {
    this.debug = enabled;
  }
};

export default {
  formatNumber,
  formatTime,
  formatDate,
  generateId,
  debounce,
  throttle,
  clamp,
  lerp,
  mapRange,
  capitalize,
  toTitleCase,
  truncate,
  removeAccents,
  sanitizeHtml,
  createElement,
  $,
  $$,
  addClass,
  removeClass,
  toggleClass,
  hasClass,
  setAttributes,
  nextFrame,
  sleep,
  deepClone,
  deepMerge,
  formatModifier,
  calculateModifier,
  getHealthColor,
  getSanityClass,
  formatDuration,
  randomThemeColor,
  copyToClipboard,
  isMobile,
  prefersReducedMotion,
  prefersDarkTheme,
  getCSSVar,
  setCSSVar,
  Logger
};