/**
 * Main Entry Point - O Chamado das Profundezas
 * Inicializa todo o jogo e coordena módulos
 */

import { GameEngine } from './game/engine.js';
import { Dice } from './utils/dice.js';
import { Storage } from './utils/storage.js';
import { GeminiClient, describeAIError } from './ai/gemini.js';
import { Renderer } from './ui/renderer.js';
import { LogManager } from './ui/log.js';
import { PanelManager, ModalManager, ToastManager, ThemeManager } from './ui/panels.js';
import { InputManager } from './ui/input.js';
import { Logger, sanitizeHtml, prefersReducedMotion, clamp } from './utils/helpers.js';

// ========================================
// GAME APP CLASS
// ========================================

class GameApp {
  constructor() {
    this.engine = null;
    this.renderer = null;
    this.logManager = null;
    this.panelManager = null;
    this.modalManager = null;
    this.toastManager = null;
    this.themeManager = null;
    this.inputManager = null;
    this.isInitialized = false;
    this.currentChargenStep = 1;
    this.chargenData = {};
  }

  /**
   * Inicializa a aplicação
   */
  async init() {
    try {
      Logger.info('Iniciando O Chamado das Profundezas...');

      // Inicializa gerenciadores de UI
      this.initUIManagers();

      // Carrega configurações
      this.loadSettings();

      // Configura event listeners globais
      this.setupGlobalEvents();

      // Verifica se há save para continuar
      const save = Storage.loadGame();
      const hasSave = save !== null && !save.meta.gameEnded;

      if (hasSave && !this.getUrlParam('new')) {
        // Pergunta se quer continuar ou novo jogo
        this.showContinueDialog();
      } else {
        // Inicia criação de personagem
        this.showCharacterCreation();
      }

      this.isInitialized = true;
      Logger.info('Jogo inicializado com sucesso!');

    } catch (error) {
      Logger.error('Erro fatal na inicialização:', error);
      this.showError('Erro ao inicializar o jogo. Recarregue a página.');
    }
  }

  /**
   * Inicializa gerenciadores de UI
   */
  initUIManagers() {
    // Renderizador
    this.renderer = new Renderer(null); // Engine será setado depois
    this.renderer.init();

    // Log Manager
    this.logManager = new LogManager(null);
    this.logManager.init(document.getElementById('log-content'));

    // Painéis
    this.panelManager = new PanelManager();
    this.panelManager.init();

    // Modais
    this.modalManager = new ModalManager();
    this.modalManager.register('chargen', document.getElementById('modal-chargen'));
    this.modalManager.register('settings', document.getElementById('modal-settings'));

    // Toasts
    this.toastManager = new ToastManager();
    this.toastManager.init();

    // Temas
    this.themeManager = new ThemeManager();
    this.themeManager.init();

    // Input
    this.inputManager = new InputManager(null); // Engine depois
    this.inputManager.init();

    // Conecta toast manager ao Storage
    window.addEventListener('toast', (e) => {
      const { message, type } = e.detail;
      this.toastManager.show(message, type);
    });
  }

  /**
   * Configura eventos globais
   */
  setupGlobalEvents() {
    // Botões do header
    document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-settings').addEventListener('click', () => this.openSettings());
    document.getElementById('btn-clear-log').addEventListener('click', () => this.clearLog());

    // Fechar modais
    document.getElementById('chargen-close').addEventListener('click', () => this.showStartOptions());

    // Navegação de criação de personagem
    document.getElementById('chargen-prev').addEventListener('click', () => this.prevChargenStep());
    document.getElementById('chargen-next').addEventListener('click', () => this.nextChargenStep());
    document.getElementById('chargen-start').addEventListener('click', () => this.startGame());

    // Ocupação customizada
    document.getElementById('chargen-occupation').addEventListener('change', (e) => {
      const customGroup = document.getElementById('chargen-custom-occupation-group');
      customGroup.classList.toggle('hidden', e.target.value !== 'custom');
    });

    // Configurações
    document.getElementById('settings-save').addEventListener('click', () => this.saveSettings());
    document.getElementById('settings-toggle-key').addEventListener('click', () => this.toggleApiKeyVisibility());
    document.getElementById('settings-test-ai').addEventListener('click', () => this.testAI());
    document.getElementById('settings-clear-save').addEventListener('click', () => this.confirmClearSave());
    document.getElementById('settings-export-save').addEventListener('click', () => this.exportSave());
    document.getElementById('settings-import-save').addEventListener('click', () => document.getElementById('settings-import-file').click());
    document.getElementById('settings-import-file').addEventListener('change', (e) => this.importSave(e));

    // Teclas globais
    document.addEventListener('keydown', (e) => this.handleGlobalKeys(e));

  }

  /**
   * Handler de teclas globais
   */
  handleGlobalKeys(e) {
    // F1 - Ajuda
    if (e.key === 'F1') {
      e.preventDefault();
      this.showHelp();
    }

    // F2 - Salvar
    if (e.key === 'F2') {
      e.preventDefault();
      this.engine?.saveGame();
    }

    // F3 - Carregar
    if (e.key === 'F3') {
      e.preventDefault();
      this.engine?.loadGame();
    }

    // Escape - Fecha modais
    if (e.key === 'Escape' && this.modalManager.activeModal) {
      const wasChargen = this.modalManager.activeModal === 'chargen';
      this.modalManager.closeActive();
      if (wasChargen) this.showStartOptions();
    }
  }

  /**
   * Carrega configurações
   */
  loadSettings() {
    const settings = Storage.loadSettings();

    // Aplica tema
    this.themeManager.setTheme(settings.theme);

    this.applyReducedMotion(settings.reducedMotion);

    // Aplica scanlines
    const scanlines = document.body;
    if (!settings.scanlines) {
      scanlines.style.setProperty('--scanline-opacity', '0');
    }

    // Preenche chave API se houver
    const apiKey = Storage.loadApiKey();
    if (apiKey) {
      document.getElementById('settings-api-key').value = apiKey;
    }

    // Preenche configurações
    document.getElementById('settings-theme').value = settings.theme;
    document.getElementById('settings-difficulty').value = settings.difficulty;
    document.getElementById('settings-auto-save').checked = settings.autoSave;
    document.getElementById('settings-reduced-motion').checked = settings.reducedMotion;
    document.getElementById('settings-scanlines').checked = settings.scanlines;
    document.getElementById('settings-use-local').checked = settings.useLocalAI;
  }

  /**
   * Mostra diálogo de continuar/novo jogo
   */
  showContinueDialog() {
    const confirmContinue = confirm(
      'Save anterior detectado.\n\n' +
      'OK - Continuar save\n' +
      'Cancelar - Novo jogo'
    );

    if (confirmContinue) {
      this.loadGame();
    } else {
      this.showCharacterCreation();
    }
  }

  /**
   * Mostra criação de personagem
   */
  showCharacterCreation() {
    this.currentChargenStep = 1;
    this.chargenData = {};
    this.selectedChoiceHandler = null;
    document.getElementById('chargen-name').value = '';
    this.renderChargenStep(1);
    this.modalManager.open('chargen');
  }

  /**
   * Opções exibidas quando a criação é fechada sem iniciar
   */
  showStartOptions() {
    this.modalManager.close('chargen');
    if (this.engine) return;
    const container = document.getElementById('choices-container');
    container.innerHTML = '<button class="choice-btn primary"><span class="choice-text">Criar investigador</span></button>';
    container.firstChild.addEventListener('click', () => this.showCharacterCreation());
  }

  /**
   * Renderiza passo da criação
   */
  renderChargenStep(step) {
    // Esconde todos
    document.querySelectorAll('.char-creation-step').forEach(s => {
      s.classList.remove('active');
      s.style.display = 'none';
    });

    // Mostra atual
    const currentStep = document.getElementById(`step-${this.getStepName(step)}`);
    if (currentStep) {
      currentStep.style.display = 'flex';
      requestAnimationFrame(() => currentStep.classList.add('active'));
    }

    // Atualiza botões
    document.getElementById('chargen-prev').disabled = step === 1;
    document.getElementById('chargen-next').classList.toggle('hidden', step === 4);
    document.getElementById('chargen-start').classList.toggle('hidden', step !== 4);

    // Render específico do passo
    switch (step) {
      case 2: this.renderAttributesStep(); break;
      case 3: this.renderEquipmentStep(); break;
      case 4: this.renderConfirmStep(); break;
    }
  }

  getStepName(step) {
    const names = { 1: 'identity', 2: 'attributes', 3: 'equipment', 4: 'confirm' };
    return names[step];
  }

  /**
   * Passo 2: Atributos (Point Buy)
   */
  renderAttributesStep() {
    this.chargenData.attributes ||= { for: 8, des: 8, con: 8, int: 8, sab: 8, car: 8 };
    const container = document.getElementById('point-buy-container');
    const attributes = ['for', 'des', 'con', 'int', 'sab', 'car'];
    const labels = { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR' };
    const descriptions = {
      for: 'Força física, combate corpo a corpo',
      des: 'Agilidade, reflexos, precisão',
      con: 'Vitalidade, resistência, HP',
      int: 'Intelecto, memória, ocultismo',
      sab: 'Percepção, intuição, vontade',
      car: 'Presença, persuasão, força de personalidade'
    };

    let html = '';
    attributes.forEach(attr => {
      const value = this.chargenData.attributes?.[attr] || 8;
      const mod = Math.floor((value - 10) / 2);
      const modStr = mod >= 0 ? `+${mod}` : `${mod}`;

      html += `
        <div class="attribute-buy-row">
          <div class="attribute-buy-name">${labels[attr]}</div>
          <div class="attribute-buy-value">
            <button class="attribute-buy-btn" data-attr="${attr}" data-delta="-1" ${value <= 8 ? 'disabled' : ''}>−</button>
            <span class="attribute-buy-current">${value}</span>
            <button class="attribute-buy-btn" data-attr="${attr}" data-delta="1" ${value >= 15 ? 'disabled' : ''}>+</button>
          </div>
          <div class="attribute-buy-mod">${modStr}</div>
          <div class="attribute-buy-desc">${descriptions[attr]}</div>
        </div>
      `;
    });

    container.innerHTML = html;

    // Event listeners
    container.querySelectorAll('.attribute-buy-btn').forEach(btn => {
      btn.addEventListener('click', () => this.modifyAttribute(btn.dataset.attr, parseInt(btn.dataset.delta)));
    });

    this.updatePointsRemaining();
  }

  /**
   * Modifica atributo no point buy
   */
  modifyAttribute(attr, delta) {
    const attrs = this.chargenData.attributes || { for: 8, des: 8, con: 8, int: 8, sab: 8, car: 8 };
    const current = attrs[attr];
    const newValue = clamp(current + delta, 8, 15);

    // Calcula pontos gastos
    const pointsUsed = Object.values(attrs).reduce((sum, v) => sum + (v - 8), 0) - (current - 8) + (newValue - 8);

    if (pointsUsed > 12) return; // Max 12 pontos

    attrs[attr] = newValue;
    this.chargenData.attributes = attrs;

    // Atualiza UI
    const row = document.querySelector(`[data-attr="${attr}"]`).closest('.attribute-buy-row');
    row.querySelector('.attribute-buy-current').textContent = newValue;
    const mod = Math.floor((newValue - 10) / 2);
    row.querySelector('.attribute-buy-mod').textContent = mod >= 0 ? `+${mod}` : `${mod}`;

    // Atualiza botões
    row.querySelector('[data-delta="-1"]').disabled = newValue <= 8;
    row.querySelector('[data-delta="1"]').disabled = newValue >= 15;

    this.updatePointsRemaining();
  }

  /**
   * Atualiza pontos restantes
   */
  updatePointsRemaining() {
    const attrs = this.chargenData.attributes || { for: 8, des: 8, con: 8, int: 8, sab: 8, car: 8 };
    const pointsUsed = Object.values(attrs).reduce((sum, v) => sum + (v - 8), 0);
    const remaining = 12 - pointsUsed;

    document.getElementById('points-remaining').textContent = remaining;

    // Desabilita botões se sem pontos
    document.querySelectorAll('.attribute-buy-btn[data-delta="1"]').forEach(btn => {
      const attr = btn.dataset.attr;
      const current = attrs[attr];
      btn.disabled = current >= 15 || remaining <= 0;
    });
  }

  /**
   * Passo 3: Equipamento
   */
  renderEquipmentStep() {
    const container = document.getElementById('equipment-kits');
    const kits = {
      academic: { name: 'Kit Acadêmico', desc: 'Livros, anotações, ferramentas de pesquisa', items: ['Livro Antigo', 'Caderno', 'Caneta'] },
      investigator: { name: 'Kit de Investigador', desc: 'Revólver, lanterna, caderno de detetive', items: ['Revólver .38', 'Lanterna', 'Caderno'] },
      medical: { name: 'Kit Médico', desc: 'Kit médico, bisturi, remédios', items: ['Kit Médico', 'Bisturi', 'Remédios'] },
      survival: { name: 'Kit de Sobrevivência', desc: 'Espingarda, cantil, bandoleira', items: ['Espingarda', 'Cantil', 'Bandoleira'] }
    };

    let html = '';
    Object.entries(kits).forEach(([id, kit]) => {
      html += `
        <div class="equipment-kit" data-kit="${id}">
          <h4>${kit.name}</h4>
          <p>${kit.desc}</p>
          <ul>${kit.items.map(i => `<li>${i}</li>`).join('')}</ul>
        </div>
      `;
    });

    container.innerHTML = html;

    container.querySelectorAll('.equipment-kit').forEach(kit => {
      kit.tabIndex = 0;
      kit.setAttribute('role', 'button');
      kit.addEventListener('click', () => this.selectEquipmentKit(kit.dataset.kit));
      kit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.selectEquipmentKit(kit.dataset.kit); }
      });
    });
    if (this.chargenData.equipmentKit) this.selectEquipmentKit(this.chargenData.equipmentKit);
  }

  selectEquipmentKit(kitId) {
    this.chargenData.equipmentKit = kitId;
    document.querySelectorAll('.equipment-kit').forEach(k => k.classList.remove('selected'));
    document.querySelector(`[data-kit="${kitId}"]`).classList.add('selected');
  }

  /**
   * Passo 4: Confirmação
   */
  renderConfirmStep() {
    const { name, occupationName, attributes, equipmentKit } = this.chargenData;
    const kitNames = { academic: 'Acadêmico', investigator: 'Investigador', medical: 'Médico', survival: 'Sobrevivência' };

    const attrsHtml = Object.entries(attributes || {}).map(([k, v]) => {
      const mod = Math.floor((v - 10) / 2);
      return `<li>${k.toUpperCase()}: ${v} (${mod >= 0 ? '+' : ''}${mod})</li>`;
    }).join('');

    document.getElementById('confirm-summary').innerHTML = `
      <div class="confirm-field"><strong>Nome:</strong> ${sanitizeHtml(name)}</div>
      <div class="confirm-field"><strong>Ocupação:</strong> ${sanitizeHtml(occupationName)}</div>
      <div class="confirm-field"><strong>Atributos:</strong><ul>${attrsHtml}</ul></div>
      <div class="confirm-field"><strong>Kit:</strong> ${kitNames[equipmentKit]}</div>
      <div class="confirm-field">Os bônus da ocupação são somados aos atributos ao iniciar.</div>
    `;
  }

  /**
   * Navegação de passos
   */
  prevChargenStep() {
    if (this.currentChargenStep > 1) {
      this.currentChargenStep--;
      this.renderChargenStep(this.currentChargenStep);
    }
  }

  nextChargenStep() {
    // Valida passo atual
    if (!this.validateChargenStep(this.currentChargenStep)) return;

    if (this.currentChargenStep < 4) {
      this.currentChargenStep++;
      this.renderChargenStep(this.currentChargenStep);
    }
  }

  validateChargenStep(step) {
    switch (step) {
      case 1:
        const name = document.getElementById('chargen-name').value.trim();
        const occupation = document.getElementById('chargen-occupation').value;
        if (!name) { alert('Digite um nome'); return false; }
        if (!occupation) { alert('Selecione uma ocupação'); return false; }

        this.chargenData.name = name;
        this.chargenData.occupation = occupation;
        this.chargenData.occupationName = occupation === 'custom'
          ? document.getElementById('chargen-custom-occupation').value.trim() || 'Outra'
          : this.getOccupationName(occupation);
        return true;

      case 2:
        if (!this.chargenData.attributes) { alert('Distribua os atributos'); return false; }
        return true;

      case 3:
        if (!this.chargenData.equipmentKit) { alert('Selecione um kit de equipamento'); return false; }
        return true;

      default:
        return true;
    }
  }

  getOccupationName(id) {
    const names = {
      professor: 'Professor Universitário',
      detective: 'Detetive Particular',
      journalist: 'Jornalista Investigativo',
      doctor: 'Médico',
      occultist: 'Ocultista',
      veteran: 'Veterano de Guerra',
      artist: 'Artista Perturbado',
      librarian: 'Bibliotecário'
    };
    return names[id] || id;
  }

  /**
   * Cria o motor do jogo ligado à interface
   */
  createEngine() {
    const settings = Storage.loadSettings();
    const engine = new GameEngine({
      useAI: !settings.useLocalAI,
      autoSave: settings.autoSave,
      onLogEntry: (entry) => entry
        ? this.logManager.addEntry(entry.type, entry.message, { turn: entry.turn, timestamp: entry.timestamp })
        : this.logManager.clearAll(),
      onStateChange: () => {
        this.renderer.renderAll();
        const { meta } = engine.getState();
        if (meta.gameEnded) this.setGameState('ended');
      },
      onChoicesUpdate: (choices) => this.renderer.updateChoices(choices),
      onLoadingChange: ({ loading, text }) => {
        this.inputManager.setEnabled(!loading);
        this.renderer[loading ? 'showLoading' : 'hideLoading'](text);
      },
      onToast: (msg, type) => this.toastManager.show(msg, type),
      onAIStatus: (connected, model) => this.renderer.updateApiStatus(connected, model),
      onGameEnd: () => this.setGameState('ended'),
      onNewGameRequest: () => this.newGame(),
      onHelp: () => this.showHelp()
    });

    // Conecta renderer e input ao engine antes de qualquer renderização
    this.engine = engine;
    this.renderer.engine = engine;
    this.inputManager.engine = engine;
    this.logManager.engine = engine;
    return engine;
  }

  setGameState(value) {
    document.documentElement.dataset.gameState = value;
  }

  newGame() {
    this.engine = null;
    this.renderer.engine = null;
    this.inputManager.engine = null;
    this.logManager.engine = null;
    this.logManager.clearAll();
    document.getElementById('choices-container').innerHTML = '';
    this.setGameState('setup');
    this.showCharacterCreation();
  }

  /**
   * Inicia o jogo
   */
  async startGame() {
    this.modalManager.close('chargen');
    this.logManager.clearAll();
    this.setGameState('playing');

    await this.createEngine().initialize({
      name: this.chargenData.name,
      occupation: this.chargenData.occupation,
      occupationName: this.chargenData.occupationName,
      attributes: this.chargenData.attributes,
      equipmentKit: this.chargenData.equipmentKit,
      newGame: true
    });

    this.inputManager.focus();
  }

  /**
   * Carrega jogo salvo
   */
  async loadGame() {
    this.setGameState('playing');
    const success = await this.createEngine().initialize({ newGame: false });
    if (success) this.inputManager.focus();
    else this.newGame();
  }

  /**
   * Salva configurações
   */
  saveSettings() {
    const settings = {
      theme: document.getElementById('settings-theme').value,
      difficulty: document.getElementById('settings-difficulty').value,
      autoSave: document.getElementById('settings-auto-save').checked,
      reducedMotion: document.getElementById('settings-reduced-motion').checked,
      scanlines: document.getElementById('settings-scanlines').checked,
      useLocalAI: document.getElementById('settings-use-local').checked
    };

    Storage.saveSettings(settings);
    Storage.saveApiKey(document.getElementById('settings-api-key').value.trim());

    this.themeManager.setTheme(settings.theme);
    document.body.style.setProperty('--scanline-opacity', settings.scanlines ? '0.03' : '0');
    this.applyReducedMotion(settings.reducedMotion);

    if (this.engine) {
      this.engine.autoSave = settings.autoSave;
      this.engine.setAIEnabled(!settings.useLocalAI);
      this.renderer.renderAll();
    }

    this.modalManager.close('settings');
    if (!this.engine) this.showStartOptions();
    this.toastManager.success('Configurações salvas');
  }

  applyReducedMotion(enabled) {
    const reduce = enabled || prefersReducedMotion();
    ['--transition-fast', '--transition-normal', '--transition-slow'].forEach(name => {
      if (reduce) document.documentElement.style.setProperty(name, '0ms');
      else document.documentElement.style.removeProperty(name);
    });
  }

  /**
   * Abre configurações
   */
  openSettings() {
    this.modalManager.open('settings');
  }

  /**
   * Faz um pedido curto à IA e mostra o resultado completo
   */
  async testAI() {
    const button = document.getElementById('settings-test-ai');
    const output = document.getElementById('settings-ai-result');
    const apiKey = document.getElementById('settings-api-key').value.trim();
    if (!apiKey) {
      output.textContent = 'Cole a chave no campo acima antes de testar.';
      return;
    }

    button.disabled = true;
    const client = new GeminiClient({ apiKey });
    try {
      const { model } = await client.request('Responda apenas com o JSON {"ok": true}', [],
        (name) => { output.textContent = `Testando ${name}...`; });
      output.textContent = `✔ Funcionou com o modelo ${model}. Clique em "Salvar Configurações".`;
    } catch (error) {
      output.textContent = [`✖ Falhou: ${describeAIError(error)}.`, ...(error.failures || [])].join('\n\n');
    } finally {
      button.disabled = false;
    }
  }

  /**
   * Toggle visibilidade da chave API
   */
  toggleApiKeyVisibility() {
    const field = document.getElementById('settings-api-key');
    const btn = document.getElementById('settings-toggle-key');
    const isPassword = field.type === 'password';
    field.type = isPassword ? 'text' : 'password';
    btn.querySelector('svg').innerHTML = isPassword
      ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
      : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
  }

  /**
   * Confirma limpar save
   */
  confirmClearSave() {
    if (confirm('Tem certeza? Isso apagará TODOS os saves e não pode ser desfeito.')) {
      Storage.clearAll();
      if (this.engine) this.engine.autoSave = false;
      location.reload();
    }
  }

  /**
   * Exporta save
   */
  exportSave() {
    const json = Storage.exportSave();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lovecraft_rpg_save_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.toastManager.success('Save exportado');
  }

  /**
   * Importa save
   */
  importSave(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      if (Storage.importSave(e.target.result)) {
        this.toastManager.success('Save importado. Recarregue a página.');
        setTimeout(() => location.reload(), 1500);
      } else {
        this.toastManager.error('Arquivo de save inválido');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  /**
   * Toggle pause
   */
  togglePause() {
    const current = document.documentElement.dataset.gameState;
    if (!this.engine || !['playing', 'paused'].includes(current)) return;

    const newState = current === 'paused' ? 'playing' : 'paused';
    this.setGameState(newState);
    this.inputManager.setEnabled(newState === 'playing');
    document.getElementById('choices-container').inert = newState === 'paused';
    this.toastManager.info(newState === 'paused' ? 'Jogo pausado' : 'Jogo retomado');
  }

  /**
   * Limpa log visual
   */
  clearLog() {
    this.logManager.clearVisual();
    this.toastManager.info('Log limpo (histórico mantido)');
  }

  /**
   * Mostra ajuda
   */
  showHelp() {
    const helpText = `
COMANDOS BÁSICOS:
• olhar/examinar [alvo] - Examina algo
• investigar [alvo] - Investiga profundamente
• procurar [local] - Busca itens/pistas ocultas
• atacar [inimigo] - Ataca com arma equipada
• defender - Postura defensiva (+2 CA)
• fugir - Tenta escapar do combate
• usar [item] - Usa item do inventário
• equipar [item] - Equipa arma/armadura
• mover/ir [direção] - Move-se (norte, sul, leste, oeste)
• falar com [NPC] - Inicia diálogo
• ler [livro] - Lê item legível
• ritual [nome] - Realiza ritual ocultista
• descansar - Recupera HP/SAN/Estresse
• inventário - Mostra itens
• status - Mostra atributos
• salvar/carregar - Gerencia saves
• dados XdY+Z - Rola dados (ex: 2d6+3)

ATALHOS:
• Enter - Envia comando
• ↑/↓ - Histórico de comandos
• Tab - Autocomplete
• Alt+L/R - Alterna painéis
• F1 - Esta ajuda
• F2 - Salvar | F3 - Carregar
• Clique num item para usar ou equipar
• Escape - Fecha modais

COMBATE:
• Ações: Atacar, Defender, Fugir, Ritual
• Iniciativa: d20 + DES
• Crítico natural 20 = dano dobrado
• Ver horrores causa perda de SAN

SANIDADE (SAN):
• 0-25: Loucura grave
• 26-50: Sintomas leves
• 51-75: Estável
• 76-100: Sã

DICAS:
• Salve frequentemente (F2)
• Investigue tudo
• Gerencie sua sanidade
• Nem tudo deve ser combatido
    `;

    alert(helpText);
  }

  /**
   * Mostra erro fatal
   */
  showError(message) {
    document.body.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0a0a0f;color:#e8e8f0;font-family:system-ui;padding:2rem;text-align:center;">
        <div>
          <h1 style="color:#c0392b;margin-bottom:1rem;">⚠ Erro Crítico</h1>
          <p style="max-width:40rem;line-height:1.6;">${message}</p>
          <button onclick="location.reload()" style="margin-top:2rem;padding:1rem 2rem;background:#4a1a5c;border:none;color:white;border-radius:4px;cursor:pointer;font-size:1.1rem;">
            Recarregar Página
          </button>
        </div>
      </div>
    `;
  }

  /**
   * Obtém parâmetro da URL
   */
  getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }
}

// ========================================
// INICIALIZAÇÃO
// ========================================

// Aguarda DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => startApp());
} else {
  startApp();
}

async function startApp() {
  const app = new GameApp();
  window.gameApp = app; // Para debug no console
  await app.init();
}

// Exporta para debug
export { GameApp, Dice, Storage };