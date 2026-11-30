export class Dice {
  /**
   * Rola um único dado de N faces
   * @param {number} sides
   * @returns {number}
   */
  static roll(sides) {
    return Math.floor(Math.random() * sides) + 1;
  }

  /**
   * Rola múltiplos dados e soma
   * @param {number} count
   * @param {number} sides
   * @returns {Object}
   */
  static rollMultiple(count, sides) {
    const rolls = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const roll = this.roll(sides);
      rolls.push(roll);
      total += roll;
    }
    return { rolls, total };
  }

  /**
   * Parseia notação de dados (ex: "2d6+3", "1d20", "3d10-1")
   * @param {string} notation
   * @returns {Object|null}
   */
  static parse(notation) {
    if (!notation || typeof notation !== 'string') return null;

    const trimmed = notation.trim().toLowerCase().replace(/\s+/g, '');

    const match = trimmed.match(/^(\d*)d(\d+)([+-]\d+)?$/);
    if (!match) return null;

    const count = match[1] ? parseInt(match[1], 10) : 1;
    const sides = parseInt(match[2], 10);
    const modifier = match[3] ? parseInt(match[3], 10) : 0;

    if (count < 1 || count > 100) return null;
    if (sides < 2 || sides > 1000) return null;

    return { count, sides, modifier };
  }

  /**
   * Rola dados baseado em notação
   * @param {string} notation
   * @returns {Object}
   */
  static rollNotation(notation) {
    const parsed = this.parse(notation);
    if (!parsed) {
      throw new Error(`Notação de dados inválida: ${notation}`);
    }

    const { count, sides, modifier } = parsed;
    const { rolls, total } = this.rollMultiple(count, sides);
    const finalTotal = total + modifier;

    return {
      rolls,
      total: finalTotal,
      baseTotal: total,
      modifier,
      notation,
      formula: `${count}d${sides}${modifier !== 0 ? (modifier > 0 ? '+' : '') + modifier : ''}`,
      sides,
      count
    };
  }

  /**
   * Teste de atributo (d20 + modificador vs CD)
   * @param {number} attributeValue
   * @param {number} dc
   * @param {number} proficiency 
   * @param {Object} options
   * @returns {Object}
   */
  static abilityCheck(attributeValue, dc, proficiency = 0, options = {}) {
    const { advantage = false, disadvantage = false, autoSuccess = false, autoFail = false } = options;

    const modifier = Math.floor((attributeValue - 10) / 2) + proficiency;

    let roll1 = this.roll(20);
    let roll2 = this.roll(20);
    let roll, isAdvantage = false, isDisadvantage = false;

    if (advantage && !disadvantage) {
      roll = Math.max(roll1, roll2);
      isAdvantage = true;
    } else if (disadvantage && !advantage) {
      roll = Math.min(roll1, roll2);
      isDisadvantage = true;
    } else {
      roll = roll1;
    }

    const isNat20 = roll === 20;
    const isNat1 = roll === 1;

    const total = roll + modifier;
    let success;

    if (autoSuccess || isNat20) {
      success = true;
    } else if (autoFail || isNat1) {
      success = false;
    } else {
      success = total >= dc;
    }

    return {
      roll,
      roll2: isAdvantage || isDisadvantage ? roll2 : null,
      modifier,
      total,
      dc,
      success,
      isNat20,
      isNat1,
      isAdvantage,
      isDisadvantage,
      degreeOfSuccess: success ? Math.floor((total - dc) / 5) + 1 : 0,
      degreeOfFailure: !success ? Math.floor((dc - total) / 5) + 1 : 0
    };
  }

  /**
   * Teste de sanidade (Call of Cthulhu style: 1d100 vs SAN)
   * @param {number} currentSanity
   * @param {number} loss
   * @returns {Object}
   */
  static sanityCheck(currentSanity, lossNotation = '1d6') {
    const roll = this.roll(100);
    const lossResult = this.rollNotation(lossNotation);
    const success = roll <= currentSanity;

    let actualLoss = 0;
    if (!success) {
      actualLoss = lossResult.total;
    } else {
      actualLoss = Math.max(1, Math.ceil(lossResult.total / 2));
    }

    const newSanity = Math.max(0, currentSanity - actualLoss);
    const breakdown = newSanity <= 0;

    return {
      roll,
      target: currentSanity,
      success,
      lossRoll: lossResult,
      actualLoss,
      newSanity,
      breakdown,
      isCriticalSuccess: roll === 1,
      isCriticalFailure: roll === 100
    };
  }

  /**
   * Rolagem de iniciativa (d20 + DES)
   * @param {number} dexterity
   * @returns {Object}
   */
  static initiative(dexterity) {
    const dexMod = Math.floor((dexterity - 10) / 2);
    const roll = this.roll(20);
    return {
      roll,
      modifier: dexMod,
      total: roll + dexMod
    };
  }

  /**
   * Dano de arma
   * @param {string} damageNotation
   * @param {Object} options
   * @returns {Object}
   */
  static damage(damageNotation, options = {}) {
    const { critical = false, damageType = 'physical' } = options;
    const result = this.rollNotation(damageNotation);

    let total = result.total;
    let rolls = [...result.rolls];

    if (critical) {
      const extraRolls = this.rollMultiple(result.count, result.sides);
      rolls = [...rolls, ...extraRolls.rolls];
      total += extraRolls.total;
    }

    return {
      rolls,
      total,
      damageType,
      isCritical: critical,
      formula: damageNotation
    };
  }

  /**
   * Cura
   * @param {string} healNotation
   * @returns {Object}
   */
  static heal(healNotation) {
    return this.rollNotation(healNotation);
  }

  /**
   * Gera array de dados para animação visual
   * @param {number} count
   * @param {number} sides
   * @returns {Array}
   */
  static generateDiceArray(count, sides) {
    return Array.from({ length: count }, () => ({
      sides,
      value: this.roll(sides),
      animating: true
    }));
  }
}

export const Probability = {
  /**
   * Chance percentual de sucesso
   * @param {number} percent
   * @returns {boolean}
   */
  chance(percent) {
    return Math.random() * 100 < percent;
  },

  /**
   * Escolhe item aleatório de array com pesos
   * @param {Array} items
   * @returns
   */
  weightedChoice(items) {
    const totalWeight = items.reduce((sum, { weight }) => sum + weight, 0);
    let random = Math.random() * totalWeight;

    for (const { item, weight } of items) {
      random -= weight;
      if (random <= 0) return item;
    }

    return items[items.length - 1]?.item;
  },

  /**
   * Embaralha array (Fisher-Yates)
   * @param {Array} array
   * @returns
   */
  shuffle(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
};

export default Dice;