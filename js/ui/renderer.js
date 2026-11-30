/**
 * Renderizador Principal
 * Atualiza toda a UI baseada no estado do jogo
 */

import { formatModifier, getSanityClass, sanitizeHtml, SKILL_LABELS } from '../utils/helpers.js';

/** Escapa texto que vem do jogador ou da IA */
const esc = value => sanitizeHtml(String(value ?? '')).replace(/"/g, '&quot;');

export class Renderer {
  constructor(engine) {
    this.engine = engine;
    this.elements = {};
    this.currentChoices = [];
    this.lastSanityClass = 'high';
    this.animationFrame = null;
  }

  /**
   * Inicializa referências DOM
   */
  init() {
    // Cache de elementos
    this.elements = {
      // Header
      sanityDisplay: document.getElementById('sanity-display'),
      hpDisplay: document.getElementById('hp-display'),
      turnDisplay: document.getElementById('turn-display'),
      locationDisplay: document.getElementById('location-display'),

      // Painel esquerdo
      charName: document.getElementById('char-name'),
      charOccupation: document.getElementById('char-occupation'),
      charLevel: document.getElementById('char-level'),
      charXp: document.getElementById('char-xp'),
      attributesGrid: document.getElementById('attributes-grid'),
      hpFill: document.getElementById('hp-fill'),
      hpText: document.getElementById('hp-text'),
      sanityFill: document.getElementById('sanity-fill'),
      sanityText: document.getElementById('sanity-text'),
      stressFill: document.getElementById('stress-fill'),
      stressText: document.getElementById('stress-text'),
      xpFill: document.getElementById('xp-fill'),
      xpText: document.getElementById('xp-text'),
      conditionsList: document.getElementById('conditions-list'),

      // Painel central
      logContent: document.getElementById('log-content'),
      choicesContainer: document.getElementById('choices-container'),

      // Painel direito
      equippedSlots: document.getElementById('equipped-slots'),
      inventoryGrid: document.getElementById('inventory-grid'),
      mapCanvas: document.getElementById('map-canvas'),
      mapLegend: document.getElementById('map-legend'),
      loreList: document.getElementById('lore-list'),

      // Abas
      tabButtons: document.querySelectorAll('.panel-tab'),
      tabPanels: document.querySelectorAll('.panel-tabpanel'),

      // Input
      inputField: document.getElementById('input-field'),
      btnSubmit: document.getElementById('btn-submit'),

      // Status
      apiStatus: document.getElementById('api-status'),
      versionDisplay: document.getElementById('version-display')
    };

    // Configura abas
    this.initTabs();

    // Renderização inicial
    this.renderAll();
  }

  /**
   * Inicializa sistema de abas
   */
  initTabs() {
    this.elements.tabButtons.forEach(btn => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });
  }

  /**
   * Alterna aba ativa
   */
  switchTab(tabId) {
    this.elements.tabButtons.forEach(btn => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active);
    });

    this.elements.tabPanels.forEach(panel => {
      const active = panel.id === `tab-${tabId}`;
      panel.classList.toggle('hidden', !active);
      panel.hidden = !active;
      if (active) panel.removeAttribute('hidden');
    });
  }

  /**
   * Renderização completa
   */
  renderAll() {
    if (!this.engine) return; // ainda não há partida
    const state = this.engine.getState();
    this.renderHeader(state);
    this.renderCharacterPanel(state);
    this.renderVitals(state);
    this.renderConditions(state);
    this.renderInventory(state);
    this.renderMap(state);
    this.renderLore(state);
    this.updateSanityTheme(state);
  }

  /**
   * Renderiza header
   */
  renderHeader(state) {
    const { player, meta, world } = state;

    this.elements.sanityDisplay.textContent = `${player.derived.sanidade}/${player.derived.sanidadeMax}`;
    this.elements.hpDisplay.textContent = `${player.derived.hp}/${player.derived.hpMax}`;
    this.elements.turnDisplay.textContent = meta.turnCount;
    this.elements.locationDisplay.textContent = this.formatLocation(player.location);
  }

  /**
   * Renderiza painel do personagem
   */
  renderCharacterPanel(state) {
    const { player } = state;

    this.elements.charName.textContent = player.name;
    this.elements.charOccupation.textContent = player.occupationName;
    this.elements.charLevel.textContent = player.level;
    this.elements.charXp.textContent = player.xp;

    // Atributos
    this.renderAttributes(player.attributes);
  }

  /**
   * Renderiza grade de atributos
   */
  renderAttributes(attributes) {
    const container = this.elements.attributesGrid;
    container.innerHTML = '';

    const attrOrder = ['for', 'des', 'con', 'int', 'sab', 'car'];
    const attrLabels = {
      for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR'
    };

    attrOrder.forEach(attr => {
      const value = attributes[attr];
      const mod = formatModifier(value);
      const modClass = value >= 10 ? 'positive' : 'negative';

      const card = document.createElement('div');
      card.className = 'attribute-card';
      card.innerHTML = `
        <div class="attribute-name">${attrLabels[attr]}</div>
        <div class="attribute-value">${value}</div>
        <div class="attribute-mod ${modClass}">${mod}</div>
      `;
      container.appendChild(card);
    });
  }

  /**
   * Renderiza barras vitais
   */
  renderVitals(state) {
    const { player } = state;
    const derived = player.derived;

    // HP
    const hpPercent = (derived.hp / derived.hpMax) * 100;
    this.elements.hpFill.style.width = `${hpPercent}%`;
    this.elements.hpText.textContent = `${derived.hp}/${derived.hpMax}`;
    this.elements.hpFill.closest('.stat-bar').classList.toggle('stat-bar-critical', hpPercent <= 25);

    // Sanidade
    const sanPercent = (derived.sanidade / derived.sanidadeMax) * 100;
    this.elements.sanityFill.style.width = `${sanPercent}%`;
    this.elements.sanityText.textContent = `${derived.sanidade}/${derived.sanidadeMax}`;

    // Atualiza classe de sanidade para tema
    const sanClass = getSanityClass(derived.sanidade, derived.sanidadeMax);
    this.updateSanityBarColor(sanClass);

    // Estresse
    const stressPercent = derived.estresse; // 0-100
    this.elements.stressFill.style.width = `${stressPercent}%`;
    this.elements.stressText.textContent = `${derived.estresse}/100`;

    // XP
    const xpNeeded = player.level * 100;
    const xpPercent = (player.xp / xpNeeded) * 100;
    this.elements.xpFill.style.width = `${xpPercent}%`;
    this.elements.xpText.textContent = `${player.xp}/${xpNeeded}`;
  }

  /**
   * Atualiza cor da barra de sanidade
   */
  updateSanityBarColor(sanClass) {
    this.elements.sanityFill.closest('.stat-bar')
      .classList.toggle('stat-bar-critical', sanClass === 'critical' || sanClass === 'low');
  }

  /**
   * Renderiza condições
   */
  renderConditions(state) {
    const container = this.elements.conditionsList;
    const conditions = state.player.conditions;

    if (!conditions.length) {
      container.innerHTML = '<p class="text-dim" style="font-size: var(--fs-sm); text-align: center;">Nenhuma condição ativa</p>';
      return;
    }

    container.innerHTML = conditions.map(cond => `
      <div class="condition-badge ${cond.type || ''}">
        <span class="condition-icon">${this.getConditionIcon(cond.type)}</span>
        <span class="condition-name">${esc(cond.name)}</span>
        ${cond.duration > 0 ? `<span class="condition-duration">${cond.duration} turnos</span>` : ''}
      </div>
    `).join('');
  }

  /**
   * Ícone para tipo de condição
   */
  getConditionIcon(type) {
    const icons = {
      injury: '🩸',
      madness: '🧠',
      poison: '☠️',
      stunned: '💫',
      restrained: '⛓️',
      frightened: '😨',
      cursed: '👁️',
      bleeding: '🩸',
      burning: '🔥',
      corrupted: '🌑'
    };
    return icons[type] || '⚠️';
  }

  /**
   * Renderiza inventário
   */
  renderInventory(state) {
    const { player } = state;

    // Equipados
    this.renderEquipped(player);

    // Mochila
    this.renderInventoryGrid(player);
  }

  /**
   * Renderiza slots equipados
   */
  renderEquipped(player) {
    const container = this.elements.equippedSlots;
    const slots = [
      { key: 'weapon', label: 'Arma', icon: '⚔️', type: 'weapon' },
      { key: 'armor', label: 'Armadura', icon: '🛡️', type: 'armor' },
      { key: 'accessory', label: 'Acessório', icon: '📿', type: 'accessory' }
    ];

    container.innerHTML = slots.map(slot => {
      const item = player.inventory.find(i =>
        i.equipped &&
        (slot.type === 'accessory' ? (i.type === 'artifact' || i.type === 'tool') : i.type === slot.type)
      );

      return `
        <div class="inventory-slot equipped" data-slot="${slot.key}" data-item-id="${esc(item?.id || '')}" title="${slot.label}">
          <span class="item-type ${item?.type || 'misc'}"></span>
          <span class="item-icon">${item?.icon || slot.icon}</span>
          <span class="item-name">${esc(item?.name || '—')}</span>
          ${item?.uses !== undefined ? `<span class="item-count">${item.uses}</span>` : ''}
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-item-id]:not([data-item-id=""])').forEach(el => {
      el.addEventListener('click', () => this.onItemClick(el.dataset.itemId));
    });
  }

  /**
   * Renderiza grade de inventário
   */
  renderInventoryGrid(player) {
    const container = this.elements.inventoryGrid;
    const maxSlots = player.maxInventorySlots || 15;
    const inSlot = new Set(['weapon', 'armor', 'accessory'].map(slot =>
      player.inventory.find(i => i.equipped &&
        (slot === 'accessory' ? (i.type === 'artifact' || i.type === 'tool') : i.type === slot))
    ));

    // Itens que não aparecem nos slots de equipamento
    const items = player.inventory.filter(i => !inSlot.has(i));

    let html = '';
    items.forEach(item => {
      html += this.createInventorySlot(item);
    });

    // Slots vazios
    const emptySlots = Math.max(0, maxSlots - player.inventory.length);
    for (let i = 0; i < emptySlots; i++) {
      html += '<div class="inventory-slot empty"></div>';
    }

    container.innerHTML = html;

    // Adiciona event listeners
    container.querySelectorAll('.inventory-slot:not(.empty)').forEach(slot => {
      slot.addEventListener('click', () => this.onItemClick(slot.dataset.itemId));
    });
  }

  /**
   * Cria HTML de slot de inventário
   */
  createInventorySlot(item) {
    const icons = {
      weapon: '⚔️', armor: '🛡️', consumable: '🧪',
      tool: '🔧', artifact: '📜', ammo: '📦',
      key: '🔑', misc: '📦'
    };

    const typeColors = {
      weapon: 'var(--accent-blood-glow)',
      armor: 'var(--xp-color)',
      consumable: 'var(--sanity-high)',
      artifact: 'var(--accent-madness-glow)',
      key: 'var(--sanity-mid)',
      tool: 'var(--text-dim)',
      misc: 'var(--text-dim)'
    };

    return `
      <div class="inventory-slot" data-item-id="${esc(item.id)}" title="${esc(item.description || item.name)}">
        <span class="item-type ${item.type}" style="background: ${typeColors[item.type] || typeColors.misc}"></span>
        <span class="item-icon">${item.icon || icons[item.type] || '📦'}</span>
        <span class="item-name">${esc(item.name)}</span>
        ${item.uses !== undefined ? `<span class="item-count">${item.uses}</span>` : ''}
        ${item.equipped ? '<span class="item-badge">E</span>' : ''}
      </div>
    `;
  }

  /**
   * Renderiza mapa simples
   */
  renderMap(state) {
    const canvas = this.elements.mapCanvas;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const world = state.world;

    // Limpa
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-input').trim();
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Desenha grade simples
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border-subtle').trim();
    ctx.lineWidth = 0.5;

    const gridSize = 20;
    for (let x = 0; x <= canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Desenha localização do jogador (centro)
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent-eldritch-glow').trim();
    ctx.beginPath();
    ctx.arc(centerX, centerY, 6, 0, Math.PI * 2);
    ctx.fill();

    // Desenha ameaças próximas
    if (world.activeThreats.length > 0) {
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent-blood-glow').trim();
      world.activeThreats.forEach((threat, i) => {
        const angle = (i / world.activeThreats.length) * Math.PI * 2;
        const dist = 80;
        const x = centerX + Math.cos(angle) * dist;
        const y = centerY + Math.sin(angle) * dist;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Legenda
    this.renderMapLegend();
  }

  /**
   * Renderiza legenda do mapa
   */
  renderMapLegend() {
    const container = this.elements.mapLegend;
    if (!container) return;

    const items = [
      { color: 'var(--accent-eldritch-glow)', label: 'Você' },
      { color: 'var(--accent-blood-glow)', label: 'Ameaças' }
    ];

    container.innerHTML = items.map(item => `
      <div class="map-legend-item">
        <span class="map-legend-color" style="background: ${item.color}"></span>
        ${item.label}
      </div>
    `).join('');
  }

  /**
   * Renderiza descobertas (Lore)
   */
  renderLore(state) {
    const container = this.elements.loreList;
    const lore = state.world.discoveredLore;

    if (!lore.length) {
      container.innerHTML = '<p class="text-dim" style="font-size: var(--fs-sm); text-align: center;">Nenhuma descoberta ainda</p>';
      return;
    }

    // Lore texts (em produção viriam de banco de dados)
    const loreTexts = {
      'culto_antigo': 'Fragmentos de rituais dedicados a Dagon. A seita opera em Innsmouth há gerações.',
      'necronomicon_pagina': 'Página rasgada do Necronomicon. "Ph\'nglui mglw\'nafh Cthulhu R\'lyeh wgah\'nagl fhtagn"',
      'diario_desaparecido': 'Diário de um investigador anterior. "Eles vêm do mar. Não confie em ninguém com olhos muito afastados."',
      'simbolo_ancestral': 'Símbolo encontrado em cavernas submarinas. Anterior à humanidade.',
      'ritual_realizado': 'Você realizou um ritual de proteção. A sensação de ser observado diminuiu.',
      'mythos_fragment': 'Conhecimento proibido sobre os Grandes Antigos.',
      'history_fragment': 'Registros históricos de Arkham. Menção a "famílias antigas" e pactos sombrios.'
    };

    container.innerHTML = lore.slice(-10).reverse().map(loreId => {
      const isNew = loreId.endsWith('_new');
      const cleanId = isNew ? loreId.slice(0, -4) : loreId;
      return `
        <div class="lore-entry ${isNew ? 'new' : ''}">
          <div class="lore-header">
            <span class="lore-title">${esc(cleanId.includes(' ') ? 'Fragmento' : this.formatLoreTitle(cleanId))}</span>
            <span class="lore-category">${this.getLoreCategory(cleanId)}</span>
          </div>
          <div class="lore-text">${esc(loreTexts[cleanId] || (cleanId.includes(' ') ? cleanId : 'Fragmento de conhecimento recuperado.'))}</div>
        </div>
      `;
    }).join('');
  }

  formatLoreTitle(id) {
    return id.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  getLoreCategory(id) {
    const cats = {
      culto: 'Culto', necronomicon: 'Tomos', diario: 'Diários',
      simbolo: 'Símbolos', ritual: 'Rituais', mythos: 'Mythos', history: 'História'
    };
    for (const [key, val] of Object.entries(cats)) {
      if (id.includes(key)) return val;
    }
    return 'Desconhecido';
  }

  /**
   * Atualiza tema baseado na sanidade
   */
  updateSanityTheme(state) {
    const sanClass = getSanityClass(state.player.derived.sanidade, state.player.derived.sanidadeMax);
    document.documentElement.dataset.sanity = sanClass;

    if (sanClass !== this.lastSanityClass) {
      this.lastSanityClass = sanClass;
      // Trigger CSS transitions
    }
  }

  /**
   * Formata nome de localização
   */
  formatLocation(loc) {
    const names = {
      arkham_university: 'Universidade de Miskatonic',
      arkham_streets: 'Ruas de Arkham',
      miskatonic_library: 'Biblioteca Miskatonic',
      innsmouth_docks: 'Docas de Innsmouth',
      innsmouth_town: 'Innsmouth',
      dunwich_village: 'Dunwich',
      kingsport_harbor: 'Porto de Kingsport',
      witch_house: 'Casa da Bruxa',
      cave_system: 'Sistema de Cavernas',
      dreamlands: 'Terras do Sonho'
    };
    return names[loc] || loc.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  /**
   * Atualiza escolhas na UI
   */
  updateChoices(choices) {
    this.currentChoices = choices;
    const container = this.elements.choicesContainer;
    container.innerHTML = choices.map(choice => this.createChoiceButton(choice)).join('');

    // Event listeners
    container.querySelectorAll('.choice-btn').forEach(btn => {
      btn.addEventListener('click', () => this.onChoiceClick(btn.dataset.choiceId));
    });
  }

  /**
   * Cria botão de escolha
   */
  createChoiceButton(choice) {
    const icons = {
      investigate: '🔍', combat: '⚔️', flee: '🏃',
      examine: '👁️', search: '🔎', talk: '💬',
      rest: '😴', ritual: '🕯️', move_on: '👣',
      use_item: '🧪', equip: '⚙️', wait: '⏳'
    };

    const hint = choice.test ? `${SKILL_LABELS[choice.test] || choice.test} · CD ${choice.difficulty}` : '';

    return `
      <button class="choice-btn ${choice.action === 'combat' ? 'danger' : ''} ${choice.primary ? 'primary' : ''}"
              data-choice-id="${esc(choice.id)}"
              ${choice.disabled ? 'disabled' : ''}>
        <span class="choice-icon">${icons[choice.id] || '▶'}</span>
        <span class="choice-text">${esc(choice.text)}</span>
        ${hint ? `<span class="choice-hint">${hint}</span>` : ''}
      </button>
    `;
  }

  /**
   * Callback de clique em escolha
   */
  onChoiceClick(choiceId) {
    const choice = this.currentChoices.find(c => c.id === choiceId);
    if (choice && this.engine) {
      this.engine.processAction(choice.text, { choice });
    }
  }

  /**
   * Callback de clique em item
   */
  onItemClick(itemId) {
    this.engine?.onItemSelected(itemId);
  }

  /**
   * Atualiza status da API
   */
  updateApiStatus(connected, model = '') {
    const el = this.elements.apiStatus;
    if (connected) {
      el.textContent = `IA: Conectada (${model})`;
      el.style.color = 'var(--sanity-high)';
    } else {
      el.textContent = 'IA: Desconectada';
      el.style.color = 'var(--text-dim)';
    }
  }

  /**
   * Mostra loading
   */
  showLoading(text = 'Processando...') {
    const overlay = document.getElementById('loading-overlay');
    const textEl = document.getElementById('loading-text');
    if (overlay && textEl) {
      textEl.textContent = text;
      overlay.classList.remove('hidden');
    }
  }

  /**
   * Esconde loading
   */
  hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.classList.add('hidden');
  }
}

export default Renderer;