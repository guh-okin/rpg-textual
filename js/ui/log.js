/**
 * Sistema de Log Narrativo
 * Gerencia exibição de mensagens no estilo terminal
 */

const MAX_LOG_ENTRIES = 200;
const LOG_TYPES = {
  NARRATIVE: 'narrative',
  SYSTEM: 'system',
  COMBAT: 'combat',
  SANITY: 'sanity',
  DISCOVERY: 'discovery',
  CHOICE: 'choice',
  ERROR: 'error'
};

const TYPE_LABELS = {
  [LOG_TYPES.NARRATIVE]: '',
  [LOG_TYPES.SYSTEM]: 'SISTEMA',
  [LOG_TYPES.COMBAT]: 'COMBATE',
  [LOG_TYPES.SANITY]: 'SANIDADE',
  [LOG_TYPES.DISCOVERY]: 'DESCOBERTA',
  [LOG_TYPES.CHOICE]: 'ESCOLHA',
  [LOG_TYPES.ERROR]: 'ERRO'
};

const TYPE_ICONS = {
  [LOG_TYPES.NARRATIVE]: '',
  [LOG_TYPES.SYSTEM]: '⚙',
  [LOG_TYPES.COMBAT]: '⚔',
  [LOG_TYPES.SANITY]: '🧠',
  [LOG_TYPES.DISCOVERY]: '💡',
  [LOG_TYPES.CHOICE]: '▶',
  [LOG_TYPES.ERROR]: '✖'
};

export class LogManager {
  constructor(engine) {
    this.engine = engine;
    this.entries = [];
    this.container = null;
    this.autoScroll = true;
    this.filterTypes = new Set(Object.values(LOG_TYPES));
    this.searchTerm = '';
  }

  /**
   * Inicializa
   */
  init(container) {
    this.container = container;
    this.render();
  }

  /**
   * Adiciona entrada ao log
   */
  addEntry(type, message, metadata = {}) {
    const entry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type,
      message,
      timestamp: metadata.timestamp || Date.now(),
      turn: metadata.turn || this.engine?.getState()?.meta?.turnCount || 0,
      metadata
    };

    this.entries.unshift(entry); // Mais recente primeiro

    // Limita tamanho
    if (this.entries.length > MAX_LOG_ENTRIES) {
      this.entries = this.entries.slice(0, MAX_LOG_ENTRIES);
    }

    // Renderiza se container existe
    if (this.container) {
      this.appendEntry(entry);
    }

    // Scroll auto se no fim
    if (this.autoScroll && this.container) {
      this.scrollToBottom();
    }

    return entry;
  }

  /**
   * Adiciona múltiplas entradas
   */
  addEntries(entries) {
    entries.forEach(e => this.addEntry(e.type, e.message, e.metadata));
  }

  /**
   * Adiciona entrada no fim do DOM (mais recente embaixo)
   */
  appendEntry(entry) {
    this.container.appendChild(this.createEntryElement(entry));
    while (this.container.children.length > MAX_LOG_ENTRIES) {
      this.container.firstElementChild.remove();
    }
  }

  /**
   * Cria elemento DOM da entrada
   */
  createEntryElement(entry) {
    const div = document.createElement('div');
    div.className = `log-entry ${entry.type}`;
    div.dataset.logId = entry.id;
    div.dataset.logType = entry.type;

    const time = new Date(entry.timestamp).toLocaleTimeString('pt-BR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    const typeLabel = TYPE_LABELS[entry.type];
    const icon = TYPE_ICONS[entry.type];

    div.innerHTML = `
      <span class="log-timestamp">[${time}]</span>
      ${typeLabel ? `<span class="log-type ${entry.type}">${typeLabel}</span>` : ''}
      <span class="log-message">${this.formatMessage(entry.message, entry.type)}</span>
    `;

    return div;
  }

  /**
   * Formata mensagem com markdown simples
   */
  formatMessage(message, type) {
    if (!message) return '';

    let formatted = message
      // Escapa HTML
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

      // Negrito
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

      // Itálico
      .replace(/\*(.+?)\*/g, '<em>$1</em>')

      // Código inline
      .replace(/`(.+?)`/g, '<code>$1</code>')

      // Destaque de números (dano, cura, etc.)
      .replace(/([+-]\d+)\s*(HP|SAN|XP|Estresse)/gi, '<span class="log-number">$1 $2</span>')

      // Dados
      .replace(/(\d+d\d+[+-]?\d*)/g, '<code class="log-dice">$1</code>')

      // Quebras de linha
      .replace(/\n/g, '<br>');

    return formatted;
  }

  /**
   * Renderiza todo o log
   */
  render() {
    if (!this.container) return;

    this.container.innerHTML = this.entries
      .slice()
      .reverse() // Mais antigo primeiro no DOM
      .filter(e => this.filterTypes.has(e.type))
      .filter(e => !this.searchTerm || e.message.toLowerCase().includes(this.searchTerm.toLowerCase()))
      .map(e => this.createEntryElement(e).outerHTML)
      .join('');

    if (this.autoScroll) {
      this.scrollToBottom();
    }
  }

  /**
   * Scroll para o fim
   */
  scrollToBottom() {
    if (this.container) {
      this.container.scrollTop = this.container.scrollHeight;
    }
  }

  /**
   * Scroll para o topo
   */
  scrollToTop() {
    if (this.container) {
      this.container.scrollTop = 0;
    }
  }

  /**
   * Limpa log visual (mantém histórico)
   */
  clearVisual() {
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  /**
   * Limpa todo o histórico
   */
  clearAll() {
    this.entries = [];
    this.clearVisual();
  }

  /**
   * Define filtro de tipos
   */
  setFilter(types) {
    this.filterTypes = new Set(types);
    this.render();
  }

  /**
   * Alterna tipo no filtro
   */
  toggleFilter(type) {
    if (this.filterTypes.has(type)) {
      this.filterTypes.delete(type);
    } else {
      this.filterTypes.add(type);
    }
    this.render();
  }

  /**
   * Define busca
   */
  setSearch(term) {
    this.searchTerm = term.toLowerCase();
    this.render();
  }

  /**
   * Exporta log como texto
   */
  exportAsText() {
    return this.entries
      .slice()
      .reverse()
      .map(e => {
        const time = new Date(e.timestamp).toLocaleString('pt-BR');
        const prefix = TYPE_LABELS[e.type] ? `[${TYPE_LABELS[e.type]}] ` : '';
        return `[${time}] ${prefix}${e.message}`;
      })
      .join('\n\n');
  }

  /**
   * Obtém entradas por tipo
   */
  getEntriesByType(type) {
    return this.entries.filter(e => e.type === type);
  }

  /**
   * Obtém últimas N entradas
   */
  getRecent(count = 10) {
    return this.entries.slice(0, count);
  }
}

/**
 * Hook para integração com engine
 */
export function createLogHook(engine) {
  const logManager = new LogManager(engine);

  return {
    onLogEntry: (entry) => {
      logManager.addEntry(entry.type, entry.message, {
        turn: entry.turn,
        ...entry.metadata
      });
    },
    logManager
  };
}

export default LogManager;