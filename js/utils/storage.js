/**
 * Sistema de Armazenamento (localStorage)
 * Gerencia saves, configurações e dados persistentes
 */

const STORAGE_KEYS = {
  GAME_SAVE: 'lovecraft_rpg_save',
  SETTINGS: 'lovecraft_rpg_settings',
  API_KEY: 'lovecraft_rpg_api_key',
  HISTORY: 'lovecraft_rpg_history',
  STATS: 'lovecraft_rpg_stats'
};

const DEFAULT_SETTINGS = {
  theme: 'horror',
  difficulty: 'normal',
  autoSave: true,
  reducedMotion: false,
  scanlines: true,
  soundEnabled: false,
  useLocalAI: false,
  apiKey: '',
  language: 'pt-BR'
};

const DEFAULT_STATS = {
  gamesPlayed: 0,
  gamesWon: 0,
  gamesLost: 0,
  totalTurns: 0,
  totalSanityLost: 0,
  monstersDefeated: 0,
  loreDiscovered: 0,
  playtime: 0,
  createdAt: Date.now()
};

/**
 * Classe para gerenciar storage
 */
export class Storage {
  /**
   * Salva estado do jogo
   * @param {Object} gameState - Estado completo do jogo
   * @returns {boolean} Sucesso
   */
  static saveGame(gameState) {
    try {
      const saveData = {
        ...gameState,
        meta: {
          ...gameState.meta,
          lastSave: Date.now(),
          version: '0.1.0'
        }
      };

      const serialized = JSON.stringify(saveData);
      localStorage.setItem(STORAGE_KEYS.GAME_SAVE, serialized);

      // Atualiza estatísticas
      this.updateStats({ lastPlayed: Date.now() });

      return true;
    } catch (error) {
      console.error('Erro ao salvar jogo:', error);
      this.showToast('Erro ao salvar jogo', 'error');
      return false;
    }
  }

  /**
   * Carrega estado do jogo
   * @returns {Object|null} Estado do jogo ou null se não houver save
   */
  static loadGame() {
    try {
      const serialized = localStorage.getItem(STORAGE_KEYS.GAME_SAVE);
      if (!serialized) return null;

      const saveData = JSON.parse(serialized);

      // Validação básica de versão/estrutura
      if (!this.validateSave(saveData)) {
        console.warn('Save inválido ou de versão antiga');
        return null;
      }

      return saveData;
    } catch (error) {
      console.error('Erro ao carregar jogo:', error);
      return null;
    }
  }

  /**
   * Valida estrutura do save
   * @param {Object} saveData - Dados do save
   * @returns {boolean}
   */
  static validateSave(saveData) {
    if (!saveData || typeof saveData !== 'object') return false;
    if (!saveData.player || !saveData.world || !saveData.meta) return false;
    if (!saveData.player.name || !saveData.player.attributes) return false;
    return true;
  }

  /**
   * Deleta save
   * @returns {boolean}
   */
  static deleteSave() {
    try {
      localStorage.removeItem(STORAGE_KEYS.GAME_SAVE);
      return true;
    } catch (error) {
      console.error('Erro ao deletar save:', error);
      return false;
    }
  }

  /**
   * Exporta save como JSON
   * @returns {string} JSON do save
   */
  static exportSave() {
    const saveData = localStorage.getItem(STORAGE_KEYS.GAME_SAVE);
    return saveData || '{}';
  }

  /**
   * Importa save de JSON
   * @param {string} jsonString - JSON do save
   * @returns {boolean} Sucesso
   */
  static importSave(jsonString) {
    try {
      const saveData = JSON.parse(jsonString);
      if (!this.validateSave(saveData)) {
        throw new Error('Save inválido');
      }
      localStorage.setItem(STORAGE_KEYS.GAME_SAVE, JSON.stringify(saveData));
      return true;
    } catch (error) {
      console.error('Erro ao importar save:', error);
      return false;
    }
  }

  /**
   * Carrega configurações
   * @returns {Object} Configurações
   */
  static loadSettings() {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (stored) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
      }
    } catch (error) {
      console.error('Erro ao carregar configurações:', error);
    }
    return { ...DEFAULT_SETTINGS };
  }

  /**
   * Salva configurações
   * @param {Object} settings - Configurações parciais ou completas
   * @returns {boolean}
   */
  static saveSettings(settings) {
    try {
      const current = this.loadSettings();
      const updated = { ...current, ...settings };
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updated));
      return true;
    } catch (error) {
      console.error('Erro ao salvar configurações:', error);
      return false;
    }
  }

  /**
   * Reseta configurações para padrão
   */
  static resetSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
  }

  /**
   * Salva chave API
   * @param {string} apiKey - Chave da API
   */
  static saveApiKey(apiKey) {
    if (apiKey) {
      localStorage.setItem(STORAGE_KEYS.API_KEY, apiKey);
    } else {
      localStorage.removeItem(STORAGE_KEYS.API_KEY);
    }
  }

  /**
   * Carrega chave API
   * @returns {string|null}
   */
  static loadApiKey() {
    return localStorage.getItem(STORAGE_KEYS.API_KEY);
  }

  /**
   * Adiciona entrada ao histórico de jogos
   * @param {Object} entry - Entrada do histórico
   */
  static addHistoryEntry(entry) {
    try {
      const history = this.loadHistory();
      history.unshift({
        ...entry,
        timestamp: Date.now(),
        id: `game_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      });

      // Mantém apenas últimos 50
      if (history.length > 50) {
        history.length = 50;
      }

      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
    } catch (error) {
      console.error('Erro ao salvar histórico:', error);
    }
  }

  /**
   * Carrega histórico
   * @returns {Array}
   */
  static loadHistory() {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.HISTORY);
      return stored ? JSON.parse(stored) : [];
    } catch (error) {
      console.error('Erro ao carregar histórico:', error);
      return [];
    }
  }

  /**
   * Atualiza estatísticas globais
   * @param {Object} updates - Atualizações parciais
   */
  static updateStats(updates) {
    try {
      const stats = this.loadStats();
      Object.assign(stats, updates);
      localStorage.setItem(STORAGE_KEYS.STATS, JSON.stringify(stats));
    } catch (error) {
      console.error('Erro ao atualizar stats:', error);
    }
  }

  /**
   * Carrega estatísticas
   * @returns {Object}
   */
  static loadStats() {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.STATS);
      return stored ? { ...DEFAULT_STATS, ...JSON.parse(stored) } : { ...DEFAULT_STATS };
    } catch (error) {
      console.error('Erro ao carregar stats:', error);
      return { ...DEFAULT_STATS };
    }
  }

  /**
   * Limpa todos os dados do jogo
   */
  static clearAll() {
    Object.values(STORAGE_KEYS).forEach(key => {
      localStorage.removeItem(key);
    });
  }

  /**
   * Verifica espaço disponível no localStorage
   * @returns {Object} { used, available, percent }
   */
  static getStorageInfo() {
    let used = 0;
    for (const key in localStorage) {
      if (localStorage.hasOwnProperty(key)) {
        used += localStorage[key].length + key.length;
      }
    }
    // localStorage típico: 5MB = ~5,242,880 chars
    const available = 5 * 1024 * 1024;
    return {
      used,
      available,
      percent: (used / available * 100).toFixed(1)
    };
  }

  /**
   * Mostra toast (delegado para UI)
   * @param {string} message
   * @param {string} type
   */
  static showToast(message, type = 'info') {
    // Será implementado via event dispatcher
    window.dispatchEvent(new CustomEvent('toast', {
      detail: { message, type }
    }));
  }
}

export default Storage;