export class InputManager {
  constructor(engine) {
    this.engine = engine;
    this.field = null;
    this.history = [];
    this.historyIndex = -1;
    this.currentInput = '';
    this.completions = [];
    this.completionIndex = -1;
    this.isProcessing = false;
  }

  init() {
    this.field = document.getElementById('input-field');
    this.submitBtn = document.getElementById('btn-submit');
    this.diceBtn = document.getElementById('btn-dice');

    this.setupEventListeners();
    this.loadHistory();
  }

  setupEventListeners() {

    this.field.addEventListener('keydown', this.handleKeydown.bind(this));
    this.submitBtn.addEventListener('click', this.handleSubmit.bind(this));

    this.diceBtn.addEventListener('click', this.showDiceRoller.bind(this));

    this.field.addEventListener('blur', () => this.hideCompletions());

    this.field.addEventListener('paste', this.handlePaste.bind(this));

    this.field.addEventListener('input', this.handleInput.bind(this));
  }

  handleKeydown(e) {
    switch (e.key) {
      case 'Enter':
        if (!e.shiftKey) {
          e.preventDefault();
          this.handleSubmit();
        }
        break;

      case 'ArrowUp':
        e.preventDefault();
        this.navigateHistory(-1);
        break;

      case 'ArrowDown':
        e.preventDefault();
        this.navigateHistory(1);
        break;

      case 'Tab':
        e.preventDefault();
        this.handleTab();
        break;

      case 'Escape':
        this.handleEscape();
        break;

      case 'PageUp':
        e.preventDefault();
        this.scrollLog(-1);
        break;

      case 'PageDown':
        e.preventDefault();
        this.scrollLog(1);
        break;
    }

    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case 'l':
          e.preventDefault();
          this.clearInput();
          break;
        case 'k':
          e.preventDefault();
          this.clearLog();
          break;
        case 's':
          e.preventDefault();
          this.engine?.saveGame();
          break;
        case 'd':
          e.preventDefault();
          this.showDiceRoller();
          break;
      }
    }
  }

  handleInput(e) {
    const value = e.target.value;
    this.currentInput = value;
    this.updateCompletions(value);
  }

  handleSubmit() {
    const value = this.field.value.trim();
    if (!value || !this.engine || this.engine.isProcessing) return;

    this.addToHistory(value);

    this.engine.processAction(value);

    this.clearInput();
    this.hideCompletions();
  }

  navigateHistory(direction) {
    if (!this.history.length) return;

    const next = this.historyIndex - direction;
    this.historyIndex = Math.max(-1, Math.min(next, this.history.length - 1));
    this.field.value = this.historyIndex < 0 ? this.currentInput : this.history[this.historyIndex];
  }

  handleTab() {
    if (this.completions.length === 0) return;

    this.completionIndex = (this.completionIndex + 1) % this.completions.length;
    this.field.value = this.field.value.replace(/\S*$/, this.completions[this.completionIndex]);
  }

  handleEscape() {
    this.hideCompletions();
    this.field.blur();
  }

  handlePaste(e) {
    const text = e.clipboardData.getData('text').trim();
    if (text.includes('\n')) {
      e.preventDefault();
      this.field.value = text.split('\n')[0];
    }
  }

  updateCompletions(value) {
    const words = value.toLowerCase().split(/\s+/);
    const lastWord = words[words.length - 1];

    if (lastWord.length < 2) {
      this.hideCompletions();
      return;
    }

    const commands = [
      'olhar', 'examinar', 'investigar', 'procurar',
      'atacar', 'defender', 'fugir', 'usar',
      'equipar', 'desequipar', 'largar', 'pegar',
      'mover', 'ir', 'norte', 'sul', 'leste', 'oeste',
      'falar', 'conversar', 'ler', 'ritual',
      'descansar', 'esperar', 'ajuda', 'comandos',
      'inventario', 'status', 'salvar', 'carregar',
      'dados', 'rolar', 'roll'
    ];

    this.completions = commands
      .filter(cmd => cmd.startsWith(lastWord))
      .slice(0, 8);

    this.completionIndex = -1;
    this.showCompletions();
  }

  showCompletions() {
  }

  hideCompletions() {
    this.completions = [];
    this.completionIndex = -1;
  }

  addToHistory(command) {
    if (this.history[0] === command) return;

    this.history.unshift(command);

    if (this.history.length > 50) {
      this.history = this.history.slice(0, 50);
    }

    this.saveHistory();
    this.historyIndex = -1;
  }

  saveHistory() {
    try {
      localStorage.setItem('lovecraft_rpg_input_history', JSON.stringify(this.history));
    } catch (e) {
      console.warn('Erro ao salvar histórico de input:', e);
    }
  }

  loadHistory() {
    try {
      const saved = localStorage.getItem('lovecraft_rpg_input_history');
      if (saved) {
        this.history = JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Erro ao carregar histórico de input:', e);
    }
  }

  clearInput() {
    this.field.value = '';
    this.currentInput = '';
    this.historyIndex = -1;
  }

  clearLog() {
    document.getElementById('log-content').innerHTML = '';
  }

  scrollLog(direction) {
    const logContent = document.getElementById('log-content');
    if (logContent) {
      logContent.scrollTop += direction * 200;
    }
  }

  showDiceRoller() {
    const notation = prompt('Notação de dados (ex: 2d6+3, 1d20):', '1d20');
    if (!notation) return;

    try {
      const result = this.rollDice(notation.trim());

      this.engine?.log('system', `🎲 ${notation}: [${result.rolls.join(', ')}] = ${result.total}`);
    } catch (e) {
      this.engine?.log('error', `Notação inválida: ${notation}`);
    }
  }

  rollDice(notation) {
    const match = notation.match(/^(\d*)d(\d+)([+-]\d+)?$/i);
    if (!match) throw new Error('Notação inválida');

    const count = parseInt(match[1]) || 1;
    const sides = parseInt(match[2]);
    const modifier = parseInt(match[3]) || 0;

    const rolls = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const roll = Math.floor(Math.random() * sides) + 1;
      rolls.push(roll);
      total += roll;
    }

    return { rolls, total: total + modifier, modifier };
  }

  setEnabled(enabled) {
    this.field.disabled = !enabled;
    this.submitBtn.disabled = !enabled;
    this.diceBtn.disabled = !enabled;

    if (enabled) {
      this.field.focus();
    }
  }

  setPlaceholder(text) {
    this.field.placeholder = text;
  }

  getValue() {
    return this.field.value;
  }

  focus() {
    this.field.focus();
  }
}

export class CommandParser {
  constructor() {
    this.patterns = this.buildPatterns();
  }

  buildPatterns() {
    return [
      { pattern: /^(ir|mover|andar|caminhar)\s+(para\s+)?(norte|sul|leste|oeste|frente|trás|dentro|fora|acima|abaixo)/i, action: 'move', extract: (m) => m[3] },

      { pattern: /^(olhar|examinar|inspecionar|ver|observar)\s+(.+)/i, action: 'examine', extract: (m) => m[2] },
      { pattern: /^(investigar|pesquisar|analisar|estudar)\s+(.+)/i, action: 'investigate', extract: (m) => m[2] },
      { pattern: /^(procurar|buscar|revirar|esquadrinhar)\s+(.+)/i, action: 'search', extract: (m) => m[2] },

      { pattern: /^(atacar|ataco|ataque|golpear|ferir|matar|atirar)(\s+(.+))?$/i, action: 'attack', extract: (m) => m[3] || null },
      { pattern: /^(defender|defesa|proteger|esquivar|aparar)/i, action: 'defend', extract: () => null },
      { pattern: /^(fugir|correr|escapar|retirar)/i, action: 'flee', extract: () => null },

      { pattern: /^(usar|uso|utilizar|aplicar|beber)\s+(.+)/i, action: 'use_item', extract: (m) => m[2] },
      { pattern: /^(equipar|vestir|colocar)\s+(.+)/i, action: 'equip', extract: (m) => m[2] },
      { pattern: /^(desequipar|remover|tirar)\s+(.+)/i, action: 'unequip', extract: (m) => m[2] },
      { pattern: /^(largar|dropar|soltar|deixar)\s+(.+)/i, action: 'drop', extract: (m) => m[2] },
      { pattern: /^(pegar|apanhar|coletar)\s+(.+)/i, action: 'take', extract: (m) => m[2] },

      { pattern: /^(falar|conversar|dialogar|perguntar)\s+(com\s+)?(.+)/i, action: 'talk', extract: (m) => m[3] },

      { pattern: /^(ler|leitura)\s+(.+)/i, action: 'read', extract: (m) => m[2] },
      { pattern: /^(ritual|cerimônia|invocar)(\s+(.+))?$/i, action: 'ritual', extract: (m) => m[3] || null },

      { pattern: /^(descansar|dormir|repousar|recuperar)/i, action: 'rest', extract: () => null },
      { pattern: /^(esperar|aguardar|parar)/i, action: 'wait', extract: () => null },

      { pattern: /^(invent[aá]rio|mochila|itens|equipamentos)$/i, action: 'show_inventory', extract: () => null },
      { pattern: /^(status|atributos|ficha|personagem)$/i, action: 'show_status', extract: () => null },
      { pattern: /^(salvar|save|gravar)( jogo)?$/i, action: 'save', extract: () => null },
      { pattern: /^(carregar|load)( jogo)?$/i, action: 'load', extract: () => null },
      { pattern: /^(ajuda|help|comandos|comando)$/i, action: 'help', extract: () => null },
      { pattern: /^(dados|rolar|roll)\s+(.+)/i, action: 'roll_dice', extract: (m) => m[2] }
    ];
  }

  parse(input) {
    const trimmed = input.trim();

    for (const { pattern, action, extract } of this.patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        const target = extract(match);
        return {
          action,
          target,
          original: input,
          confidence: 0.9
        };
      }
    }

    return {
      action: 'free',
      target: trimmed,
      original: input,
      confidence: 0.3
    };
  }

  getSuggestions(partial) {
    const words = partial.toLowerCase().split(/\s+/);
    const lastWord = words[words.length - 1];

    const verbs = [
      'olhar', 'examinar', 'investigar', 'procurar',
      'atacar', 'defender', 'fugir', 'usar',
      'equipar', 'desequipar', 'largar', 'pegar',
      'mover', 'ir', 'falar', 'ler', 'ritual',
      'descansar', 'esperar', 'salvar', 'carregar'
    ];

    const directions = ['norte', 'sul', 'leste', 'oeste', 'frente', 'trás', 'dentro', 'fora'];

    let suggestions = [];

    if (words.length === 1) {
      suggestions = verbs.filter(v => v.startsWith(lastWord));
    } else if (words.length === 2 && ['ir', 'mover', 'olhar', 'examinar'].includes(words[0])) {
      suggestions = directions.filter(d => d.startsWith(lastWord));
    }

    return suggestions.slice(0, 8);
  }
}

export default { InputManager, CommandParser };