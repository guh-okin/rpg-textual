/**
 * Game Engine - Loop principal e processamento de turnos
 * Coordena IA, estado, combate e UI
 */

import { GameStateManager, createGameState, getSkillModifier, getTotalAC, getEquippedItem } from './state.js';
import { ENEMIES } from './enemies.js';
import { Dice } from '../utils/dice.js';
import { GeminiClient, LocalFallback, describeAIError } from '../ai/gemini.js';
import { AIParser } from '../ai/parser.js';
import { PromptTemplates, SYSTEM_PROMPT } from '../ai/prompts.js';
import { CommandParser } from '../ui/input.js';
import { Storage } from '../utils/storage.js';
import { generateId, calculateModifier, removeAccents, SKILL_LABELS, Logger } from '../utils/helpers.js';

const MAX_SAVED_LOG = 80;
const PROFICIENCY = 2;

export class GameEngine {
  constructor(options = {}) {
    this.stateManager = new GameStateManager();
    this.parser = new AIParser({ strictMode: false });
    this.localFallback = new LocalFallback();
    this.commandParser = new CommandParser();
    this.aiClient = null;

    this.useAI = options.useAI !== false;
    this.autoSave = options.autoSave !== false;

    this.isProcessing = false;
    this.currentCombat = null;
    this.choices = [];
    this.logHistory = [];

    const noop = () => {};
    ['onLogEntry', 'onStateChange', 'onChoicesUpdate', 'onLoadingChange', 'onToast',
      'onAIStatus', 'onGameEnd', 'onNewGameRequest', 'onHelp'].forEach(name => {
      this[name] = options[name] || noop;
    });
  }

  // ========================================
  // INICIALIZAÇÃO
  // ========================================

  async initialize(playerData = {}) {
    if (!playerData.newGame) return this.loadGame();

    this.stateManager = new GameStateManager(createGameState(playerData));
    this.setupAI();
    this.notifyStateChange();

    this.isProcessing = true;
    this.setLoading(true, 'Gerando cenário inicial...');
    try {
      const state = this.stateManager.getStateRef();
      this.log('system', 'Bem-vindo a Arkham. A noite está apenas começando...');
      await this.narrate(PromptTemplates.opening(state.player, state.world), { kind: 'opening', action: 'Início' });
    } finally {
      this.isProcessing = false;
      this.setLoading(false);
    }
    this.notifyStateChange();
    this.persist();
    return true;
  }

  setupAI(silent = false) {
    this.aiClient = null;
    if (this.useAI) {
      const client = new GeminiClient({ systemPrompt: SYSTEM_PROMPT });
      if (client.hasApiKey()) this.aiClient = client;
    }
    this.onAIStatus(!!this.aiClient, this.aiClient?.model || '');
    if (!silent) {
      this.log('system', this.aiClient
        ? `IA ativada (${this.aiClient.model}).`
        : 'Modo offline: as cenas vêm de textos prontos.');
    }
  }

  setAIEnabled(enabled) {
    const before = !!this.aiClient;
    this.useAI = enabled;
    this.setupAI(true);
    if (before !== !!this.aiClient) {
      this.log('system', this.aiClient ? 'IA ativada.' : 'Modo offline ativado.');
    }
  }

  // ========================================
  // NARRATIVA
  // ========================================

  async narrate(prompt, info = {}) {
    const state = this.stateManager.getStateRef();
    let raw = null;

    if (this.aiClient) {
      try {
        raw = await this.aiClient.generate(prompt, state.world.history, (model, attempt) => {
          this.setLoading(true, attempt === 1
            ? 'Consultando a IA...'
            : `Tentando outro modelo (${model})...`);
        });
        this.onAIStatus(true, this.aiClient.model);
      } catch (error) {
        Logger.error('Erro na IA:', error);
        const reason = describeAIError(error);
        const detail = error.detail ? ` Detalhe: ${error.detail}` : '';
        this.log('system', `A IA falhou: ${reason}. Esta cena usará o modo offline.${detail}`);
        this.onToast(`IA indisponível: ${reason}`, 'warning');
      }
    }

    if (raw === null) raw = await this.localFallback.generate(info.kind, state, info);

    const parsed = await this.parser.parse(raw, {
      hasThreats: state.world.activeThreats.length > 0
    });

    this.log('narrative', parsed.narrative);
    this.applyChanges(parsed.worldChanges);

    this.stateManager.updateWorld(world => ({
      ...world,
      history: [...world.history, {
        action: info.action || 'ação',
        narrative: parsed.narrative.slice(0, 600),
        success: info.success,
        timestamp: Date.now()
      }].slice(-20)
    }));

    if (this.checkGameEnd()) return;

    if (parsed.combatTrigger) {
      this.startCombat(parsed.combatTrigger);
      return;
    }

    if (parsed.choices?.length) this.updateChoices(parsed.choices);
    else this.updateDefaultChoices();
  }

  applyChanges(changes) {
    if (!changes || !Object.keys(changes).length) return;
    const before = this.stateManager.getStateRef().player;
    const loreBefore = this.stateManager.getStateRef().world.discoveredLore.length;
    this.stateManager.applyWorldChanges(changes);
    const after = this.stateManager.getStateRef().player;

    const diff = [['HP', 'hp'], ['SAN', 'sanidade'], ['Estresse', 'estresse']]
      .map(([label, key]) => [label, after.derived[key] - before.derived[key]])
      .filter(([, d]) => d !== 0)
      .map(([label, d]) => `${label} ${d > 0 ? '+' : ''}${d}`);
    if (diff.length) this.log('system', diff.join(' | '));
    if (this.stateManager.getStateRef().world.discoveredLore.length > loreBefore) {
      this.log('discovery', 'Nova descoberta registrada.');
    }
    if (after.level > before.level) this.log('discovery', `Você subiu para o nível ${after.level}!`);
  }

  // ========================================
  // AÇÕES DO JOGADOR
  // ========================================

  async processAction(input, context = {}) {
    const text = String(input || '').trim();
    const choice = context.choice || this.findChoice(text);

    if (choice?.action === 'new_game') return this.onNewGameRequest();
    if (!text || this.isProcessing) return;

    const command = choice ? null : this.commandParser.parse(text);
    if (command && this.runSystemCommand(command)) return;

    if (this.stateManager.getStateRef().meta.gameEnded) return;

    this.isProcessing = true;
    this.setLoading(true, 'Processando...');
    try {
      this.log('choice', choice ? choice.text : text);

      let spentTurn;
      if (this.currentCombat) {
        spentTurn = this.processCombatAction(choice?.id || command.action, command?.target);
      } else if (choice) {
        spentTurn = await this.executeChoice(choice);
      } else {
        spentTurn = await this.executeCommand(command, text);
      }

      if (spentTurn !== false) this.incrementTurn();
      this.checkGameEnd();
    } catch (error) {
      Logger.error('Erro ao processar ação:', error);
      this.log('system', 'Erro ao processar ação. Tente novamente.');
      this.onToast('Erro ao processar ação', 'error');
    } finally {
      this.isProcessing = false;
      this.setLoading(false);
      this.notifyStateChange();
      if (this.autoSave) this.persist();
    }
  }

  runSystemCommand({ action, target }) {
    const { player } = this.stateManager.getStateRef();
    switch (action) {
      case 'help':
        this.onHelp();
        return true;
      case 'save':
        this.saveGame();
        return true;
      case 'load':
        this.loadGame();
        return true;
      case 'show_inventory':
        this.log('system', `Inventário: ${player.inventory.map(i => i.name + (i.equipped ? ' (equipado)' : '')).join(', ') || 'vazio'}`);
        return true;
      case 'show_status':
        this.log('system', `${player.name} | HP ${player.derived.hp}/${player.derived.hpMax} | SAN ${player.derived.sanidade}/${player.derived.sanidadeMax} | ` +
          Object.entries(player.attributes).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' '));
        return true;
      case 'roll_dice':
        try {
          const r = Dice.rollNotation(target);
          this.log('system', `🎲 ${r.formula}: [${r.rolls.join(', ')}] = ${r.total}`);
        } catch {
          this.log('system', 'Notação inválida. Exemplo: dados 2d6+3');
        }
        return true;
      default:
        return false;
    }
  }

  async executeChoice(choice) {
    if (choice.action === 'rest') return this.rest();
    if (choice.action === 'ritual') return this.performRitual(choice.text);
    if (choice.action === 'use_item') return this.useItem();
    if (choice.action === 'combat') {
      const threat = this.stateManager.getStateRef().world.activeThreats[0];
      if (threat) {
        this.startCombat({ enemyId: threat.id, enemyName: threat.name });
        return true;
      }
    }

    const success = choice.test ? this.resolveTest(choice.test, choice.difficulty || 12) : undefined;
    await this.explore(choice.text, { skill: choice.test, success });
    return true;
  }

  async executeCommand({ action, target }, text) {
    const tests = { examine: ['perception', 10], investigate: ['investigation', 12], search: ['investigation', 14] };

    if (action === 'rest') return this.rest();
    if (action === 'use_item') return this.useItem(target);
    if (['equip', 'unequip', 'drop'].includes(action)) return this.manageItem(action, target);
    if (action === 'ritual') return this.performRitual(text);

    let skill, success;
    if (tests[action]) {
      skill = tests[action][0];
      success = this.resolveTest(skill, tests[action][1]);
    }
    await this.explore(text, { skill, success });
    return true;
  }

  async explore(action, { skill, success } = {}) {
    const state = this.stateManager.getStateRef();
    const additional = skill
      ? `O jogo já rolou o teste de ${skill}: ${success ? 'SUCESSO' : 'FALHA'}. Narre de acordo com esse resultado.`
      : '';
    const prompt = PromptTemplates.exploration(state.player, state.world, action, {
      history: state.world.history,
      additional
    });
    await this.narrate(prompt, { kind: 'exploration', action, skill, success });
  }

  resolveTest(skill, difficulty) {
    const state = this.stateManager.getStateRef();
    const attribute = state.player.attributes[this.getAttributeForSkill(skill)];
    const proficiency = state.player.skills[skill] ? PROFICIENCY : 0;
    const result = Dice.abilityCheck(attribute, difficulty, proficiency);
    this.logTestResult(skill, difficulty, result);
    if (result.isNat1) this.applyChanges({ sanidade: -Dice.rollNotation('1d4').total });
    return result.success;
  }

  rest() {
    if (this.stateManager.getStateRef().world.activeThreats.length) {
      this.log('system', 'Não há como descansar com uma ameaça por perto.');
      return false;
    }
    this.log('narrative', 'Você procura um canto seguro e descansa por algumas horas.');
    this.applyChanges({
      hp: Dice.rollNotation('1d4+1').total,
      sanidade: Math.min(Dice.rollNotation('1d6').total, 5),
      estresse: -Dice.rollNotation('1d6').total
    });
    this.stateManager.updateWorld(w => ({
      ...w,
      timeOfDay: w.timeOfDay === 'night' ? 'dawn' : 'night',
      dayCount: w.timeOfDay === 'dawn' ? w.dayCount + 1 : w.dayCount
    }));
    this.updateDefaultChoices();
    return true;
  }

  performRitual() {
    if (this.resolveTest('occultism', 15)) {
      this.log('discovery', 'O ritual funciona! A realidade treme.');
      this.applyChanges({ sanidade: -5, discoveredLore: ['ritual_realizado'] });
    } else {
      this.log('sanity', 'O ritual falha. Algo responde ao seu chamado...');
      this.applyChanges({ sanidade: -10, conditions: ['corrupção menor'] });
    }
    this.updateDefaultChoices();
    return true;
  }

  // ========================================
  // ITENS
  // ========================================

  findItem(query) {
    const { inventory } = this.stateManager.getStateRef().player;
    const norm = s => removeAccents(String(s || '').toLowerCase()).trim();
    const q = norm(query).replace(/^(o|a|os|as|um|uma|meu|minha)\s+/, '');
    if (!q) return null;
    return inventory.find(i => i.id === query) ||
      inventory.find(i => norm(i.name).includes(q) || q.includes(norm(i.name))) || null;
  }

  useItem(query) {
    const { inventory } = this.stateManager.getStateRef().player;
    const item = query ? this.findItem(query) : inventory.find(i => i.type === 'consumable');

    if (!item || item.type !== 'consumable') {
      this.log('system', query ? 'Você não tem um item usável com esse nome.' : 'Você não tem itens consumíveis.');
      return false;
    }

    const roll = n => Dice.rollNotation(n).total;
    const effects = {
      heal_1d8: () => ({ hp: roll('1d8+1') }),
      heal_1d4: () => ({ hp: roll('1d4') }),
      reduce_stress_1d6: () => ({ estresse: -roll('1d6') }),
      reduce_stress_1d4: () => ({ estresse: -roll('1d4') }),
      sanity_1d6_stress_1d6: () => ({ sanidade: Math.min(roll('1d6'), 5), estresse: -roll('1d6') })
    };

    this.log('narrative', `Você usa: ${item.name}.`);
    if (item.effect === 'cure_poison') {
      this.stateManager.updatePlayer(p => ({ ...p, conditions: p.conditions.filter(c => c.type !== 'poison') }));
      this.log('system', 'Venenos e doenças tratados.');
    } else if (effects[item.effect]) {
      this.applyChanges(effects[item.effect]());
    }

    const uses = (item.uses ?? 1) - 1;
    this.stateManager.updatePlayer(p => ({
      ...p,
      inventory: uses > 0
        ? p.inventory.map(i => i === item || i.id === item.id ? { ...i, uses } : i)
        : p.inventory.filter(i => i.id !== item.id)
    }));
    return true;
  }

  manageItem(action, query) {
    const item = this.findItem(query);
    if (!item) {
      this.log('system', 'Item não encontrado no inventário.');
      return false;
    }
    if (action === 'equip' && !['weapon', 'armor', 'artifact', 'tool'].includes(item.type)) {
      this.log('system', `${item.name} não pode ser equipado.`);
      return false;
    }

    const slot = i => (i.type === 'weapon' || i.type === 'armor') ? i.type : 'accessory';
    this.stateManager.updatePlayer(p => {
      if (action === 'drop') return { ...p, inventory: p.inventory.filter(i => i.id !== item.id) };
      return {
        ...p,
        inventory: p.inventory.map(i => {
          if (i.id === item.id) return { ...i, equipped: action === 'equip' };
          if (action === 'equip' && slot(i) === slot(item)) return { ...i, equipped: false };
          return i;
        })
      };
    });

    const verbs = { equip: 'equipa', unequip: 'guarda', drop: 'larga' };
    this.log('system', `Você ${verbs[action]}: ${item.name}.`);
    return false;
  }

  /** Clique em um item na interface */
  onItemSelected(itemId) {
    if (this.isProcessing || this.stateManager.getStateRef().meta.gameEnded) return;
    const item = this.findItem(itemId);
    if (!item) return;

    if (item.type === 'consumable') {
      if (this.currentCombat) return this.processAction('usar ' + item.name);
      this.useItem(item.id);
    } else if (this.currentCombat) {
      this.log('system', 'Não dá para trocar de equipamento durante o combate.');
    } else {
      this.manageItem(item.equipped ? 'unequip' : 'equip', item.id);
    }
    this.checkGameEnd();
    this.notifyStateChange();
    if (this.autoSave) this.persist();
  }

  // ========================================
  // COMBATE
  // ========================================

  startCombat(trigger) {
    const template = ENEMIES[trigger.enemyId] || ENEMIES.cultist;
    const enemy = {
      ...template,
      id: trigger.enemyId || 'cultist',
      name: trigger.enemyName || template.name,
      hp: template.maxHP
    };

    this.currentCombat = { id: generateId('combat_'), round: 1, enemy, defending: false };
    this.stateManager.updateWorld(w => ({ ...w, activeThreats: [{ id: enemy.id, name: enemy.name }] }));

    this.log('combat', `⚔ COMBATE INICIADO: ${enemy.name} ⚔`);
    this.log('sanity', 'A visão do inimigo abala sua mente.');
    this.applyChanges({ sanidade: -Dice.rollNotation(enemy.sanityLoss).total });
    if (this.checkGameEnd()) return;

    const { player } = this.stateManager.getStateRef();
    const mine = Dice.initiative(player.attributes.des).total;
    const theirs = Dice.initiative(enemy.dex).total;
    this.log('system', `Iniciativa: você ${mine} x ${theirs} ${enemy.name}`);

    if (theirs > mine || trigger.initiative === 'enemy') this.enemyTurn();
    if (this.currentCombat) this.updateCombatChoices();
    this.notifyStateChange();
  }

  /** @returns {boolean} se o turno foi gasto */
  processCombatAction(action, target) {
    const { enemy } = this.currentCombat;

    switch (action) {
      case 'attack':
        this.playerAttack(enemy);
        break;
      case 'defend':
        this.currentCombat.defending = true;
        this.log('combat', 'Você assume postura defensiva (+2 de defesa neste turno).');
        break;
      case 'flee':
        if (this.resolveTest('stealth', enemy.dex)) {
          this.log('combat', 'Você consegue se desvencilhar e fugir!');
          this.endCombat();
          return true;
        }
        break;
      case 'ritual':
        if (this.resolveTest('occultism', 15)) {
          const damage = Dice.rollNotation('2d6+2').total;
          enemy.hp -= damage;
          this.log('combat', `O ritual fere a criatura! ${damage} de dano.`);
          this.applyChanges({ sanidade: -2 });
        } else {
          this.log('sanity', 'O ritual falha! A energia retumba contra você.');
          this.applyChanges({ sanidade: -Dice.rollNotation('1d6').total });
        }
        break;
      case 'use_item':
        if (!this.useItem(target)) return false;
        break;
      default:
        this.log('system', 'Em combate, use: atacar, defender, fugir, ritual ou usar [item].');
        return false;
    }

    if (this.checkGameEnd()) return true;
    if (enemy.hp <= 0) {
      this.handleEnemyDefeated(enemy);
      return true;
    }

    this.enemyTurn();
    if (this.currentCombat) {
      this.currentCombat.round++;
      this.log('system', `${enemy.name}: ${enemy.hp}/${enemy.maxHP} HP — rodada ${this.currentCombat.round}`);
      this.updateCombatChoices();
    }
    return true;
  }

  playerAttack(enemy) {
    const state = this.stateManager.getStateRef();
    const weapon = getEquippedItem(state, 'weapon');
    const ranged = !!(weapon?.range || weapon?.finesse);
    const attribute = state.player.attributes[ranged ? 'des' : 'for'];

    const result = Dice.abilityCheck(attribute, enemy.ac, PROFICIENCY);
    this.logTestResult('ataque', enemy.ac, result, 'combat');

    if (!result.success) {
      this.log('combat', 'Seu ataque falha!');
      return;
    }
    const damage = Dice.damage(weapon?.damage || '1d4', { critical: result.isNat20 });
    const total = Math.max(1, damage.total + (ranged ? 0 : calculateModifier(attribute)));
    enemy.hp -= total;
    this.log('combat', `Acerto com ${weapon?.name || 'os punhos'}! Dano: ${total}${damage.isCritical ? ' (CRÍTICO)' : ''}`);
  }

  enemyTurn() {
    const combat = this.currentCombat;
    const { enemy } = combat;

    for (let i = 0; i < enemy.attacks && this.currentCombat; i++) {
      const state = this.stateManager.getStateRef();
      const ac = getTotalAC(state) + (combat.defending ? 2 : 0);
      const result = Dice.abilityCheck(enemy.str, ac, PROFICIENCY);

      if (!result.success) {
        this.log('combat', `${enemy.name} ataca, mas você esquiva!`);
        continue;
      }
      const damage = Dice.damage(enemy.damage, { critical: result.isNat20 });
      this.log('combat', `${enemy.name} acerta você! Dano: ${damage.total}`);
      this.applyChanges({ hp: -damage.total, sanidade: -1 });
      if (this.stateManager.getStateRef().player.derived.hp <= 0) this.handlePlayerDowned();
    }
    combat.defending = false;
    this.checkGameEnd();
  }

  handleEnemyDefeated(enemy) {
    this.log('combat', `${enemy.name} cai! Você venceu o combate.`);
    this.log('system', `Você ganha ${enemy.xp} XP.`);
    this.applyChanges({ xp: enemy.xp });
    this.endCombat();
  }

  handlePlayerDowned() {
    this.log('combat', 'Você cai inconsciente! Fazendo teste de morte...');
    const { player } = this.stateManager.getStateRef();
    const result = Dice.abilityCheck(player.attributes.con, 10);
    this.logTestResult('sobrevivência', 10, result, 'combat');

    if (result.success) {
      this.log('system', 'Você acorda horas depois, ferido. Seu agressor se foi.');
      this.applyChanges({ hp: 1, conditions: ['ferimento grave'] });
      this.endCombat();
    } else {
      this.applyChanges({ gameEnd: true, endingType: 'death' });
      this.checkGameEnd();
    }
  }

  endCombat() {
    this.currentCombat = null;
    this.stateManager.updateWorld(w => ({ ...w, activeThreats: [] }));
    this.updateDefaultChoices();
  }

  updateCombatChoices() {
    const choices = [
      { id: 'attack', text: 'Atacar', action: 'combat' },
      { id: 'defend', text: 'Defender-se' },
      { id: 'flee', text: 'Tentar fugir' },
      { id: 'ritual', text: 'Realizar ritual' }
    ];
    if (this.stateManager.getStateRef().player.inventory.some(i => i.type === 'consumable')) {
      choices.push({ id: 'use_item', text: 'Usar item' });
    }
    this.updateChoices(choices);
  }

  // ========================================
  // FIM DE JOGO
  // ========================================

  /** @returns {boolean} se o jogo terminou */
  checkGameEnd() {
    let { player, meta } = this.stateManager.getStateRef();
    if (!meta.gameEnded) {
      if (player.derived.hp <= 0) this.stateManager.applyWorldChanges({ gameEnd: true, endingType: 'death' });
      else if (player.derived.sanidade <= 0) this.stateManager.applyWorldChanges({ gameEnd: true, endingType: 'madness' });
      else return false;
      meta = this.stateManager.getStateRef().meta;
    }
    if (!this.endAnnounced) {
      this.endAnnounced = true;
      const endings = {
        death: 'Você morre. A escuridão o consome.',
        madness: 'Sua mente se parte. Não resta ninguém para contar a verdade.'
      };
      this.currentCombat = null;
      this.log('sanity', endings[meta.endingType] || 'Sua investigação chegou ao fim.');
      this.showNewGameChoice();
      this.onGameEnd(meta.endingType);
    }
    return true;
  }

  showNewGameChoice() {
    this.updateChoices([{ id: 'new_game', text: 'Começar uma nova investigação', action: 'new_game', primary: true }]);
  }

  // ========================================
  // UTILITÁRIOS
  // ========================================

  findChoice(input) {
    const norm = s => removeAccents(String(s).toLowerCase()).trim();
    return this.choices.find(c => c.id === input || norm(c.text) === norm(input)) || null;
  }

  getAttributeForSkill(skill) {
    const map = {
      investigation: 'int', occultism: 'int', medicine: 'int', history: 'int',
      nature: 'int', religion: 'int', arcana: 'int',
      stealth: 'des', acrobatics: 'des', sleightOfHand: 'des',
      perception: 'sab', survival: 'sab', insight: 'sab', willpower: 'sab',
      athletics: 'for', intimidation: 'car', persuasion: 'car',
      performance: 'car', deception: 'car'
    };
    return map[skill] || 'int';
  }

  incrementTurn() {
    this.stateManager.update(state => ({
      ...state,
      meta: { ...state.meta, turnCount: state.meta.turnCount + 1 }
    }), 'turn_increment');
  }

  updateChoices(choices) {
    this.choices = choices;
    this.onChoicesUpdate(choices);
  }

  updateDefaultChoices() {
    this.updateChoices([
      { id: 'explore', text: 'Explorar os arredores', test: 'perception', difficulty: 10 },
      { id: 'investigate', text: 'Investigar pistas', test: 'investigation', difficulty: 12 },
      { id: 'move_on', text: 'Prosseguir com cautela', test: 'stealth', difficulty: 8 },
      { id: 'rest', text: 'Descansar', action: 'rest' }
    ]);
  }

  logTestResult(skill, dc, result, type = 'system') {
    const mod = result.modifier >= 0 ? `+${result.modifier}` : `${result.modifier}`;
    const crit = result.isNat20 ? ' 🎯 CRÍTICO!' : result.isNat1 ? ' 💥 FALHA CRÍTICA!' : '';
    this.log(type, `Teste de ${SKILL_LABELS[skill] || skill} (CD ${dc}): d20[${result.roll}]${mod} = ${result.total}${crit} → ${result.success ? 'SUCESSO' : 'FALHA'}`);
  }

  log(type, message) {
    const entry = {
      type,
      message,
      timestamp: Date.now(),
      turn: this.stateManager.getStateRef().meta.turnCount
    };
    this.logHistory = [...this.logHistory, entry].slice(-MAX_SAVED_LOG);
    this.onLogEntry(entry);
  }

  notifyStateChange() {
    this.onStateChange(this.stateManager.getSummary());
  }

  setLoading(loading, text = '') {
    this.onLoadingChange({ loading, text });
  }

  persist() {
    const ok = Storage.saveGame({
      ...this.stateManager.getState(),
      session: { choices: this.choices, combat: this.currentCombat, log: this.logHistory }
    });
    if (ok) this.stateManager.markSaved();
    return ok;
  }

  saveGame() {
    if (this.isProcessing) return;
    if (this.persist()) this.onToast('Jogo salvo', 'success');
  }

  loadGame() {
    if (this.isProcessing) return false;
    const saved = Storage.loadGame();
    if (!saved) {
      this.onToast('Nenhum jogo salvo', 'warning');
      return false;
    }
    const { session = {}, ...state } = saved;
    this.stateManager = new GameStateManager(state);
    this.currentCombat = session.combat || null;
    this.endAnnounced = false;
    this.logHistory = session.log || [];
    this.onLogEntry(null); // limpa o log na tela
    this.logHistory.forEach(entry => this.onLogEntry(entry));
    this.setupAI(true);

    if (state.meta.gameEnded) this.checkGameEnd();
    else if (session.choices?.length) this.updateChoices(session.choices);
    else this.updateDefaultChoices();

    this.notifyStateChange();
    this.onToast('Jogo carregado', 'info');
    return true;
  }

  getState() {
    return this.stateManager.getState();
  }
}

export default GameEngine;
