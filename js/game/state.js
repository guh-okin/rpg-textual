import { deepClone, generateId, calculateModifier } from '../utils/helpers.js';
import { Dice } from '../utils/dice.js';

const ATTRIBUTE_NAMES = ['for', 'des', 'con', 'int', 'sab', 'car'];
const ATTRIBUTE_LABELS = {
  for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR'
};

const SKILL_LIST = [
  'investigation', 'occultism', 'medicine', 'stealth', 'willpower',
  'persuasion', 'perception', 'athletics', 'acrobatics', 'survival',
  'history', 'nature', 'religion', 'arcana', 'intimidation', 'deception',
  'insight', 'sleightOfHand', 'performance'
];

const OCCUPATIONS = {
  professor: {
    name: 'Professor Universitário',
    skills: ['history', 'occultism', 'investigation', 'persuasion'],
    startingItems: ['Livro Antigo', 'Caderno de Anotações', 'Caneta-tinteiro'],
    attributeBonus: { int: 1, sab: 1 }
  },
  detective: {
    name: 'Detetive Particular',
    skills: ['investigation', 'perception', 'insight', 'intimidation'],
    startingItems: ['Revólver .38', 'Caderno de Detetive', 'Lanterna'],
    attributeBonus: { des: 1, sab: 1 }
  },
  journalist: {
    name: 'Jornalista Investigativo',
    skills: ['investigation', 'persuasion', 'deception', 'history'],
    startingItems: ['Câmera', 'Bloco de Notas', 'Passe de Imprensa'],
    attributeBonus: { int: 1, car: 1 }
  },
  doctor: {
    name: 'Médico',
    skills: ['medicine', 'investigation', 'occultism', 'insight'],
    startingItems: ['Kit Médico', 'Bisturi', 'Frascos de Remédios'],
    attributeBonus: { int: 1, con: 1 }
  },
  occultist: {
    name: 'Ocultista',
    skills: ['occultism', 'religion', 'arcana', 'investigation'],
    startingItems: ['Amuleto Protetor', 'Grimório Fragmentado', 'Vela Ritualística'],
    attributeBonus: { int: 1, sab: 1 }
  },
  veteran: {
    name: 'Veterano de Guerra',
    skills: ['athletics', 'intimidation', 'survival', 'perception'],
    startingItems: ['Espingarda', 'Medalha', 'Cantil'],
    attributeBonus: { for: 1, con: 1 }
  },
  artist: {
    name: 'Artista Perturbado',
    skills: ['performance', 'deception', 'insight', 'occultism'],
    startingItems: ['Sketchbook', 'Carvão', 'Absinto'],
    attributeBonus: { car: 1, sab: 1 }
  },
  librarian: {
    name: 'Bibliotecário',
    skills: ['history', 'investigation', 'arcana', 'religion'],
    startingItems: ['Ficha de Catálogo', 'Lupa', 'Chaves Mestras'],
    attributeBonus: { int: 1, sab: 1 }
  }
};

const ITEM_IDS = {
  'Revólver .38': 'revolver', 'Espingarda': 'shotgun', 'Bisturi': 'scalpel',
  'Kit Médico': 'medkit', 'Frascos de Remédios': 'medicine', 'Cantil': 'canteen',
  'Lanterna': 'flashlight', 'Livro Antigo': 'book_ancient', 'Amuleto Protetor': 'amulet',
  'Grimório Fragmentado': 'grimoire', 'Absinto': 'whiskey',
  'Caderno de Anotações': 'notebook', 'Caderno de Detetive': 'notebook_det'
};

const EQUIPMENT_KITS = {
  academic: {
    name: 'Kit Acadêmico',
    items: [
      { id: 'book_ancient', name: 'Livro Antigo', type: 'artifact', description: 'Contém fragmentos de lore', weight: 1 },
      { id: 'notebook', name: 'Caderno de Anotações', type: 'misc', description: 'Para registrar descobertas', weight: 0.5 },
      { id: 'pen', name: 'Caneta-tinteiro', type: 'misc', description: 'Nunca falha', weight: 0.1 }
    ]
  },
  investigator: {
    name: 'Kit de Investigador',
    items: [
      { id: 'revolver', name: 'Revólver .38', type: 'weapon', damage: '1d8', range: 15, weight: 1.5, ammo: 6 },
      { id: 'flashlight', name: 'Lanterna', type: 'tool', description: 'Ilumina 20m', weight: 0.5 },
      { id: 'notebook_det', name: 'Caderno de Detetive', type: 'misc', description: 'Registros de casos', weight: 0.3 }
    ]
  },
  medical: {
    name: 'Kit Médico',
    items: [
      { id: 'medkit', name: 'Kit Médico', type: 'consumable', effect: 'heal_1d8', uses: 3, weight: 1 },
      { id: 'scalpel', name: 'Bisturi', type: 'weapon', damage: '1d4', finesse: true, weight: 0.2 },
      { id: 'medicine', name: 'Frascos de Remédios', type: 'consumable', effect: 'cure_poison', uses: 2, weight: 0.5 }
    ]
  },
  survival: {
    name: 'Kit de Sobrevivência',
    items: [
      { id: 'shotgun', name: 'Espingarda', type: 'weapon', damage: '2d6', range: 30, twoHanded: true, weight: 3.5, ammo: 2 },
      { id: 'canteen', name: 'Cantil', type: 'consumable', effect: 'reduce_stress_1d6', uses: 3, weight: 1 },
      { id: 'bandolier', name: 'Bandoleira', type: 'armor', acBonus: 1, weight: 2 }
    ]
  }
};

export function createInitialPlayer(data = {}) {
  const occupation = OCCUPATIONS[data.occupation] || {
    name: data.occupationName || 'Investigador',
    skills: ['investigation', 'perception', 'willpower', 'history'],
    startingItems: ['Caderno de Anotações'],
    attributeBonus: {}
  };

  const attributes = { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10, ...data.attributes };

  Object.entries(occupation.attributeBonus).forEach(([attr, bonus]) => {
    attributes[attr] = Math.min(18, (attributes[attr] || 10) + bonus);
  });

  const skills = {};
  SKILL_LIST.forEach(skill => {
    skills[skill] = occupation.skills.includes(skill) ? 1 : 0;
  });

  const kit = EQUIPMENT_KITS[data.equipmentKit];
  const inventory = (kit?.items || []).map(item => createItem(item.id, item));
  occupation.startingItems.forEach(itemName => {
    const id = ITEM_IDS[itemName] || itemName.toLowerCase().replace(/\s+/g, '_');
    const item = createItem(id, ITEM_IDS[itemName] ? {} : { name: itemName });
    if (!inventory.some(i => i.id === item.id)) inventory.push(item);
  });

  const hpMax = 10 + calculateModifier(attributes.con);
  const sanityMax = 100;

  return {
    name: data.name || 'Investigador',
    occupation: data.occupation || 'professor',
    occupationName: occupation.name,
    attributes,
    derived: {
      hp: hpMax,
      hpMax,
      sanidade: sanityMax,
      sanidadeMax: sanityMax,
      estresse: 0,
      ac: 10 + calculateModifier(attributes.des),
      initiative: calculateModifier(attributes.des),
      speed: 30
    },
    skills,
    inventory,
    conditions: [],
    location: data.startLocation || 'arkham_university',
    xp: 0,
    level: 1,
    maxInventorySlots: 15,
    money: 50, 
    madnesses: [],
    corruption: 0
  };
}

export function createInitialWorld() {
  return {
    currentScene: null,
    history: [],
    discoveredLore: [],
    activeThreats: [],
    timeOfDay: 'night',
    dayCount: 1,
    majorChoices: [],
    visitedLocations: [],
    worldState: {}, 
    rumors: [],
    safeHavens: ['arkham_university', 'miskatonic_library'],
    threatLevel: 1 
  };
}

export function createInitialMeta() {
  return {
    turnCount: 0,
    gameStarted: Date.now(),
    lastSave: null,
    difficulty: 'normal',
    gameVersion: '0.1.0',
    totalPlaytime: 0,
    sessionStart: Date.now(),
    rngSeed: null 
  };
}

function createItem(id, overrides = {}) {
  const baseItems = {
    revolver: { id: 'revolver', name: 'Revólver .38', type: 'weapon', damage: '1d8', range: 15, weight: 1.5, ammo: 6, maxAmmo: 6, currentAmmo: 6, equipped: false },
    shotgun: { id: 'shotgun', name: 'Espingarda', type: 'weapon', damage: '2d6', range: 30, twoHanded: true, weight: 3.5, ammo: 2, maxAmmo: 2, currentAmmo: 2, equipped: false },
    scalpel: { id: 'scalpel', name: 'Bisturi', type: 'weapon', damage: '1d4', finesse: true, weight: 0.2, equipped: false },

    bandolier: { id: 'bandolier', name: 'Bandoleira', type: 'armor', acBonus: 1, weight: 2, equipped: false },
    coat: { id: 'coat', name: 'Casaco Pesado', type: 'armor', acBonus: 1, weight: 2, equipped: true },

    medkit: { id: 'medkit', name: 'Kit Médico', type: 'consumable', effect: 'heal_1d8', uses: 3, weight: 1, stackable: true },
    canteen: { id: 'canteen', name: 'Cantil', type: 'consumable', effect: 'reduce_stress_1d6', uses: 3, weight: 1, stackable: true },
    medicine: { id: 'medicine', name: 'Remédios', type: 'consumable', effect: 'cure_poison', uses: 2, weight: 0.5, stackable: true },
    whiskey: { id: 'whiskey', name: 'Garrafa de Whiskey', type: 'consumable', effect: 'sanity_1d6_stress_1d6', uses: 2, weight: 0.8, stackable: true },

    flashlight: { id: 'flashlight', name: 'Lanterna', type: 'tool', description: 'Ilumina 20m', weight: 0.5, equipped: false },
    notebook: { id: 'notebook', name: 'Caderno', type: 'tool', description: 'Para anotações', weight: 0.3, stackable: true },
    lockpick: { id: 'lockpick', name: 'Kit de Lockpick', type: 'tool', bonus: { stealth: 1 }, weight: 0.2 },

    amulet: { id: 'amulet', name: 'Amuleto Protetor', type: 'artifact', effect: 'sanity_save_advantage', weight: 0.1, equipped: false },
    grimoire: { id: 'grimoire', name: 'Grimório Fragmentado', type: 'artifact', lore: 'mythos_fragment', weight: 1, readable: true },

    book_ancient: { id: 'book_ancient', name: 'Livro Antigo', type: 'artifact', lore: 'history_fragment', weight: 1, readable: true }
  };

  const base = baseItems[id] || { id, name: id, type: 'misc', weight: 1 };
  return { ...base, ...overrides, id: overrides.id || id };
}

function baseName(text) {
  return /[ A-ZÀ-Ú]/.test(text) ? { name: text } : {};
}

export function createGameState(playerData = {}) {
  const player = createInitialPlayer(playerData);
  const world = createInitialWorld();
  const meta = createInitialMeta();

  autoEquipStartingGear(player);

  return {
    player,
    world,
    meta,
    _version: '0.1.0'
  };
}

function autoEquipStartingGear(player) {

  const weapon = player.inventory.find(i => i.type === 'weapon');
  if (weapon) weapon.equipped = true;

  const armor = player.inventory.find(i => i.type === 'armor');
  if (armor) armor.equipped = true;

  const accessory = player.inventory.find(i => i.type === 'artifact' || i.type === 'tool');
  if (accessory && !accessory.equipped) accessory.equipped = true;
}

export class GameStateManager {
  constructor(initialState = null) {
    this.state = initialState || createGameState();
    this.history = [];
    this.historyIndex = -1;
    this.maxHistory = 50;
    this.listeners = new Set();
    this.dirty = false;
  }

  getState() {
    return deepClone(this.state);
  }

  getStateRef() {
    return this.state;
  }

  /**
   * @param {Function} updater
   * @param {string} actionName
   */
  update(updater, actionName = 'update') {
    const previousState = deepClone(this.state);
    const newState = updater(this.state);

    if (newState !== this.state) {
      this.state = newState;
      this.dirty = true;

      this.addToHistory(previousState, actionName);

      this.notifyListeners();
    }

    return this.state;
  }

  updatePlayer(updater) {
    return this.update(state => {
      const newPlayer = updater(state.player);
      if (newPlayer !== state.player) {
        return { ...state, player: newPlayer };
      }
      return state;
    }, 'player_update');
  }

  updateWorld(updater) {
    return this.update(state => {
      const newWorld = updater(state.world);
      if (newWorld !== state.world) {
        return { ...state, world: newWorld };
      }
      return state;
    }, 'world_update');
  }

  applyWorldChanges(changes) {
    if (!changes || Object.keys(changes).length === 0) return;

    this.update(state => {
      let newState = { ...state };

      if (changes.sanidade !== undefined || changes.hp !== undefined ||
          changes.estresse !== undefined || changes.xp !== undefined) {
        newState = {
          ...newState,
          player: {
            ...newState.player,
            derived: {
              ...newState.player.derived,
              sanidade: clamp(newState.player.derived.sanidade + (changes.sanidade || 0), 0, newState.player.derived.sanidadeMax),
              hp: clamp(newState.player.derived.hp + (changes.hp || 0), 0, newState.player.derived.hpMax),
              estresse: clamp(newState.player.derived.estresse + (changes.estresse || 0), 0, 100)
            },
            xp: (newState.player.xp || 0) + (changes.xp || 0)
          }
        };
      }

      if (changes.xp) {
        let { level, xp } = newState.player;
        let { hp, hpMax } = newState.player.derived;
        while (xp >= level * 100) {
          xp -= level * 100;
          level++;
          hpMax += 2;
          hp += 2;
        }
        newState = {
          ...newState,
          player: { ...newState.player, level, xp, derived: { ...newState.player.derived, hp, hpMax } }
        };
      }

      if (changes.conditions?.length) {
        newState = {
          ...newState,
          player: {
            ...newState.player,
            conditions: [...newState.player.conditions, ...changes.conditions
              .filter(c => !newState.player.conditions.some(owned => owned.name === c))
              .map(c => ({
              id: generateId('cond_'),
              name: c,
              type: this.inferConditionType(c),
              duration: -1,
              source: 'narrative'
            }))]
          }
        };
      }

      if (changes.discoveredLore?.length) {
        const newLore = changes.discoveredLore.filter(l => !newState.world.discoveredLore.includes(l));
        if (newLore.length) {
          newState = {
            ...newState,
            world: {
              ...newState.world,
              discoveredLore: [...newState.world.discoveredLore, ...newLore]
            }
          };
        }
      }

      if (changes.inventory?.length) {
        newState = {
          ...newState,
          player: {
            ...newState.player,
            inventory: [...newState.player.inventory, ...changes.inventory
              .map(i => typeof i === 'string' ? createItem(i.toLowerCase().replace(/\s+/g, '_'), baseName(i)) : createItem(i.id, i))
              .filter(item => !newState.player.inventory.some(owned => owned.id === item.id))]
          }
        };
      }

      if (changes.removedItems?.length) {
        newState = {
          ...newState,
          player: {
            ...newState.player,
            inventory: newState.player.inventory.filter(i => !changes.removedItems.includes(i.id))
          }
        };
      }

      if (changes.location) {
        newState = {
          ...newState,
          player: { ...newState.player, location: changes.location },
          world: {
            ...newState.world,
            visitedLocations: [...new Set([...newState.world.visitedLocations, changes.location])]
          }
        };
      }

      if (changes.majorChoice) {
        newState = {
          ...newState,
          world: {
            ...newState.world,
            majorChoices: [...newState.world.majorChoices, {
              choice: changes.majorChoice,
              turn: newState.meta.turnCount,
              location: newState.player.location
            }]
          }
        };
      }

      if (changes.combatVictory) {
        newState = {
          ...newState,
          world: {
            ...newState.world,
            activeThreats: newState.world.activeThreats.filter(t => t.id !== changes.defeatedEnemyId)
          }
        };
      }

      if (changes.gameEnd) {
        newState = {
          ...newState,
          meta: { ...newState.meta, gameEnded: true, endingType: changes.endingType }
        };
      }

      return newState;
    }, 'apply_world_changes');
  }

  inferConditionType(name) {
    const lower = name.toLowerCase();
    if (lower.includes('ferimento') || lower.includes('corte') || lower.includes('tiro') || lower.includes('mordida')) return 'injury';
    if (lower.includes('loucur') || lower.includes('mania') || lower.includes('fobia') || lower.includes('paranoia')) return 'madness';
    if (lower.includes('veneno') || lower.includes('doença') || lower.includes('envenenad')) return 'poison';
    if (lower.includes('atordo') || lower.includes('stun') || lower.includes('tonto')) return 'stunned';
    if (lower.includes('amarrad') || lower.includes('agarrad') || lower.includes('imobilizad')) return 'restrained';
    return 'other';
  }

  addToHistory(previousState, actionName) {
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }

    this.history.push({
      state: previousState,
      action: actionName,
      timestamp: Date.now()
    });

    if (this.history.length > this.maxHistory) {
      this.history.shift();
    } else {
      this.historyIndex = this.history.length - 1;
    }
  }

  undo() {
    if (this.historyIndex >= 0) {
      const entry = this.history[this.historyIndex];
      this.state = deepClone(entry.state);
      this.historyIndex--;
      this.dirty = true;
      this.notifyListeners();
      return true;
    }
    return false;
  }

  redo() {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      const entry = this.history[this.historyIndex];
      this.state = deepClone(entry.state);
      this.dirty = true;
      this.notifyListeners();
      return true;
    }
    return false;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notifyListeners() {
    this.listeners.forEach(listener => {
      try {
        listener(this.getState());
      } catch (e) {
        console.error('Listener error:', e);
      }
    });
  }

  markSaved() {
    this.dirty = false;
    this.state.meta.lastSave = Date.now();
  }

  isDirty() {
    return this.dirty;
  }

  serialize() {
    return JSON.stringify(this.state);
  }

  static deserialize(jsonString) {
    const state = JSON.parse(jsonString);
    const manager = new GameStateManager(state);
    return manager;
  }

  getSummary() {
    const { player, world, meta } = this.state;
    return {
      name: player.name,
      occupation: player.occupationName,
      level: player.level,
      xp: player.xp,
      hp: `${player.derived.hp}/${player.derived.hpMax}`,
      sanity: `${player.derived.sanidade}/${player.derived.sanidadeMax}`,
      stress: player.derived.estresse,
      location: player.location,
      turn: meta.turnCount,
      day: world.dayCount,
      time: world.timeOfDay,
      threats: world.activeThreats.length,
      lore: world.discoveredLore.length,
      playtime: meta.totalPlaytime + (Date.now() - meta.sessionStart)
    };
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function getSkillModifier(state, skill) {
  const player = state.player;
  const attrMap = {
    investigation: 'int', occultism: 'int', medicine: 'int', history: 'int',
    nature: 'int', religion: 'int', arcana: 'int',
    stealth: 'des', acrobatics: 'des', sleightOfHand: 'des',
    perception: 'sab', survival: 'sab', insight: 'sab',
    athletics: 'for', intimidation: 'car', persuasion: 'car',
    performance: 'car', deception: 'car', willpower: 'sab'
  };

  const attr = attrMap[skill] || 'int';
  const attrMod = calculateModifier(player.attributes[attr]);
  const prof = player.skills[skill] ? 2 : 0;
  return attrMod + prof;
}

export function hasItem(state, itemId) {
  return state.player.inventory.some(i => i.id === itemId);
}

export function getEquippedItem(state, slot) {
  // slot: 'weapon', 'armor', 'accessory'
  return state.player.inventory.find(i => i.equipped && (i.type === slot || (slot === 'accessory' && (i.type === 'artifact' || i.type === 'tool'))));
}

export function getEquippedWeaponDamage(state) {
  const weapon = getEquippedItem(state, 'weapon');
  return weapon?.damage || '1d4';
}

export function getTotalAC(state) {
  let ac = state.player.derived.ac;
  const armor = getEquippedItem(state, 'armor');
  if (armor) ac += armor.acBonus || 0;
  return ac;
}

export default GameStateManager;