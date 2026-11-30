/**
 * Bestiário
 */

export const ENEMIES = {
  deep_one: { name: 'Homem-Peixe de Innsmouth', maxHP: 22, ac: 13, damage: '1d6+2', attacks: 1, sanityLoss: '1d6', str: 14, dex: 12, xp: 150 },
  deep_one_hybrid: { name: 'Híbrido de Innsmouth', maxHP: 15, ac: 12, damage: '1d6+1', attacks: 1, sanityLoss: '1d4', str: 13, dex: 13, xp: 75 },
  cultist: { name: 'Cultista do Grande Antigo', maxHP: 11, ac: 12, damage: '1d4+2', attacks: 1, sanityLoss: '1d4', str: 11, dex: 12, xp: 50 },
  cultist_leader: { name: 'Sumo Sacerdote', maxHP: 27, ac: 14, damage: '1d6+3', attacks: 2, sanityLoss: '1d6', str: 12, dex: 14, xp: 300 },
  shoggoth: { name: 'Shoggoth', maxHP: 150, ac: 14, damage: '3d6+5', attacks: 3, sanityLoss: '2d10', str: 22, dex: 14, xp: 2000 },
  ghoul: { name: 'Ghoul', maxHP: 27, ac: 14, damage: '1d6+1', attacks: 2, sanityLoss: '1d6', str: 15, dex: 14, xp: 200 },
  mi_go: { name: 'Mi-Go', maxHP: 18, ac: 15, damage: '1d8+2', attacks: 2, sanityLoss: '1d8', str: 12, dex: 16, xp: 400 },
  star_vampire: { name: 'Vampiro Estelar', maxHP: 45, ac: 15, damage: '2d6+4', attacks: 2, sanityLoss: '1d10', str: 18, dex: 15, xp: 800 },
  hunting_horror: { name: 'Horror Caçador', maxHP: 38, ac: 16, damage: '2d8+4', attacks: 3, sanityLoss: '1d8', str: 18, dex: 17, xp: 600 },
};
