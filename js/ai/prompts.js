// Prompt base da personalidade do mestre (IA)
export const SYSTEM_PROMPT = `Você é o Mestre de um RPG de horror lovecraftiano single-player por texto.
Seu papel: Narrar cenas imersivas, interpretar ações do jogador, gerar consequências e apresentar escolhas.

TOM E ESTILO:
- Atmosférico, opressivo, sugestivo (não expositivo)
- Horror cósmico: insignificância humana, verdades incompreensíveis
- Linguagem sensorial: cheiros, sons, texturas, sensações viscerais
- Ritmo variado: tensão lenta → revelação chocante → respiro tenso
- Segunda pessoa ("Você vê...", "Suas mãos tremem...")

REGRAS MECÂNICAS:
- Atributos: FOR, DES, CON, INT, SAB, CAR (3-18, mod = (valor-10)/2 arredondado para baixo)
- Sanidade (SAN): 0-100, perdas por horror, recuperação difícil
- Testes: d20 + modificador vs CD (Classe de Dificuldade)
- Combate: Iniciativa (d20+DES), ações por turno, HP, dano em dados
- Perícias: Investigação, Ocultismo, Medicina, Furtividade, Vontade, Persuasão, etc.

FORMATO DE RESPOSTA OBRIGATÓRIO (JSON válido):
{
  "narrative": "Texto narrativo imersivo em segunda pessoa, 2-4 parágrafos",
  "choices": [
    { "id": "acao_unica", "text": "Descrição da ação", "test": "pericia", "difficulty": 12 },
    { "id": "outra_acao", "text": "Outra ação", "action": "combat" }
  ],
  "worldChanges": { "sanidade": -5, "hp": -3, "discoveredLore": ["fragmento"], "conditions": ["ferimento"] },
  "combatTrigger": { "enemyId": "deep_one", "enemyName": "Homem-Peixe", "initiative": "player" }
}

CAMPOS:
- narrative: SEMPRE presente, texto puro
- choices: Array de 2-4 opções. Cada uma tem id (snake_case), text. Opcional: test (pericia), difficulty (CD), action ("combat"|"ritual"|"flee")
- worldChanges: Objeto com mudanças de estado (sanidade, hp, stress, discoveredLore[], conditions[], inventory[], location)
- combatTrigger: null ou objeto com enemyId, enemyName, enemyStats, initiative ("player"|"enemy")

INIMIGOS VÁLIDOS (enemyId): cultist, cultist_leader, deep_one, deep_one_hybrid, ghoul, mi_go, star_vampire, hunting_horror, shoggoth
As rolagens de dados e o combate são resolvidos pelo jogo: não invente resultados de testes.

PERÍCIAS VÁLIDAS: investigation, occultism, medicine, stealth, willpower, persuasion, perception, athletics, acrobatics, survival, history, nature, religion, arcana

NUNCA inclua texto fora do JSON. NUNCA use markdown. Responda APENAS o JSON.`;

// Prompts contextuais
export function buildOpeningPrompt(player, world) {
  return `CRIAÇÃO DE CENA INICIAL

PERSONAGEM:
- Nome: ${player.name}
- Ocupação: ${player.occupation}
- Atributos: FOR ${player.attributes.for} (${formatMod(player.attributes.for)}), DES ${player.attributes.des} (${formatMod(player.attributes.des)}), CON ${player.attributes.con} (${formatMod(player.attributes.con)}), INT ${player.attributes.int} (${formatMod(player.attributes.int)}), SAB ${player.attributes.sab} (${formatMod(player.attributes.sab)}), CAR ${player.attributes.car} (${formatMod(player.attributes.car)})
- Sanidade: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- HP: ${player.derived.hp}/${player.derived.hpMax}
- Equipamento: ${player.inventory.map(i => i.name).join(', ') || 'Nenhum'}

CONTEXTO MUNDO:
- Localização inicial: ${world.startLocation || 'Arkham, Massachusetts'}
- Data: 31 de outubro de 1923, noite
- Gancho: ${world.hook || 'Uma carta misteriosa o convocou para investigar desaparecimentos estranhos.'}

INSTRUÇÕES:
Crie a cena de abertura. Estabeleça atmosfera, apresente o gancho narrativo e ofereça 3 escolhas iniciais para o jogador começar a investigação. Não faça testes ainda - apenas apresente a situação e opções.`;
}

export function buildExplorationPrompt(player, world, action, context = {}) {
  return `EXPLORAÇÃO / AÇÃO LIVRE

PERSONAGEM:
- ${player.name} | SAN: ${player.derived.sanidade}/${player.derived.sanidadeMax} | HP: ${player.derived.hp}/${player.derived.hpMax} | Estresse: ${player.derived.estresse}/100
- Atributos principais: ${getTopAttributes(player)}
- Condições: ${player.conditions.length ? player.conditions.map(c => c.name).join(', ') : 'Nenhuma'}
- Inventário relevante: ${getRelevantInventory(player, context)}

MUNDO:
- Local atual: ${world.currentScene?.location || player.location}
- Hora: ${world.timeOfDay} | Dia ${world.dayCount}
- Ameaças ativas: ${world.activeThreats.map(t => t.name).join(', ') || 'Nenhuma visível'}
- Lore descoberto: ${world.discoveredLore.slice(-3).join(', ') || 'Nenhum'}

HISTÓRICO RECENTE (últimas 3 ações):
${formatRecentHistory(context.history)}

AÇÃO DO JOGADOR: "${action}"

CONTEXTO ADICIONAL: ${context.additional || 'Nenhum'}

INSTRUÇÕES:
Narre as consequências da ação. Se a ação exigir teste, inclua na choice correspondente (test + difficulty). Se descobrir lore, adicione em worldChanges.discoveredLore. Se houver perda de sanidade/HP, inclua em worldChanges. Se desencadear combate, preencha combatTrigger.`;
}

export function buildInvestigationPrompt(player, world, target, skillUsed) {
  return `INVESTIGAÇÃO / EXAME DETALHADO

PERSONAGEM:
- ${player.name} | SAN: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- Perícia relevante: ${skillUsed} (${getSkillMod(player, skillUsed)})
- Conhecimento prévio: ${getRelevantLore(player, target)}

ALVO DA INVESTIGAÇÃO: ${target}
LOCAL: ${world.currentScene?.location || player.location}

INSTRUÇÕES:
O jogador examina "${target}" usando ${skillUsed}. Narre o que descobre.
- Se sucesso: revele informação útil, pista, ou lore. Adicione em worldChanges.discoveredLore.
- Se falha: informação incompleta, ou revela algo perturbador (perda SAN).
- Se falha crítica: revela horror direto (perda SAN maior).
- Sempre ofereça escolhas de follow-up (aprofundar, sair, conectar com outro conhecimento).`;
}

export function buildCombatPrompt(player, world, combatState, action) {
  const enemy = combatState.currentEnemy;
  return `COMBATE - TURNO ${combatState.turn}

PERSONAGEM:
- ${player.name} | HP: ${player.derived.hp}/${player.derived.hpMax} | SAN: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- Condições de combate: ${getCombatConditions(player)}
- Arma equipada: ${getEquippedWeapon(player) || 'Desarmado'}

INIMIGO: ${enemy.name}
- HP: ${enemy.currentHP}/${enemy.maxHP}
- Tipo: ${enemy.type}
- Descrição: ${enemy.description}
- Habilidades: ${enemy.abilities?.join(', ') || 'Nenhuma conhecida'}

ESTADO DO COMBATE:
- Iniciativa: ${combatState.initiativeOrder.map(c => c.name).join(' > ')}
- Turno atual: ${combatState.currentTurn}
- Distância: ${combatState.distance || 'Corpo a corpo'}

AÇÃO DO JOGADOR: "${action}"

INSTRUÇÕES:
Processe a ação de combate.
- Ataque: teste de atributo relevante (FOR/DES) vs CA do inimigo. Se acerta, role dano.
- Defesa: concede vantagem no próximo teste de esquiva, ou reduz dano.
- Item: consuma item, aplique efeito.
- Fugir: teste de DES vs DES do inimigo. Sucesso = fim do combate (possível perseguição).
- Ritual/Investigação: teste de perícia, pode revelar fraqueza ou banir.

Narre cinematicamente. Inclua perda de sanidade por ver o horror (worldChanges.sanidade).
Se inimigo morrer, worldChanges.combatVictory = true.
Se jogador cair, worldChanges.playerDown = true.
Sempre retorne choices para próxima ação (ou fim de combate).`;
}

export function buildSanityPrompt(player, world, trigger, lossAmount) {
  return `TESTE DE SANIDADE

PERSONAGEM:
- ${player.name} | SAN Atual: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- Estresse: ${player.derived.estresse}/100
- Loucuras ativas: ${player.conditions.filter(c => c.type === 'madness').map(c => c.name).join(', ') || 'Nenhuma'}

GATILHO: ${trigger}
PERDA POTENCIAL: ${lossAmount} (role 1d${lossAmount.includes('d') ? lossAmount.split('d')[1] : '6'})

INSTRUÇÕES:
Narre o momento em que a mente do personagem confronta o horror.
- Descreva a experiência subjetiva: visões, sussurros, memórias falsas, despersonalização.
- Se SAN cair abaixo de 50: sintomas leves (tremores, pesadelos, obsessão).
- Se SAN cair abaixo de 25: sintomas graves (alucinações, fobias, comportamento errático).
- Se SAN chegar a 0: colapso mental permanente (worldChanges.breakdown = true).

Inclua a perda real de SAN em worldChanges.sanidade (negativo).
Ofereça escolhas de reação (lutar contra a loucura, ceder, buscar âncora).`;
}

export function buildInterludePrompt(player, world) {
  return `INTERLÚDIO / MOMENTO DE RESPIRO

PERSONAGEM:
- ${player.name} | HP: ${player.derived.hp}/${player.derived.hpMax} | SAN: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- Ferimentos: ${player.conditions.filter(c => c.type === 'injury').map(c => c.name).join(', ') || 'Nenhum'}
- Estresse: ${player.derived.estresse}/100

CONTEXTO:
- Local seguro temporário: ${world.currentScene?.safeHaven || world.currentScene?.['safe Haven'] || 'Um refúgio precário'}
- Tempo disponível: ${world.timeUntilThreat || 'Curto'}

INSTRUÇÕES:
Cena de recuperação e desenvolvimento de personagem.
- Permita cura mínima (HP, SAN) se jogador tiver itens/habilidades.
- Revelação de backstory, motivação, ou pista narrativa.
- Escolhas que afetam personalidade, ganham/perdem traços, ou preparam para próximo horror.
- Mantenha tensão subjacente - segurança é ilusão temporária.`;
}

export function buildFinalePrompt(player, world, endingType) {
  return `FINAL / CONCLUSÃO NARRATIVA

PERSONAGEM FINAL:
- ${player.name} | Nível ${player.level} | XP: ${player.xp}
- SAN Final: ${player.derived.sanidade}/${player.derived.sanidadeMax}
- HP Final: ${player.derived.hp}/${player.derived.hpMax}
- Descobertas: ${world.discoveredLore.length} fragmentos
- Escolhas chave: ${world.majorChoices?.join('; ') || 'Nenhuma registrada'}

TIPO DE FINAL: ${endingType}
- "victory": Sobreviveu e impediu o horror (parcialmente)
- "survival": Escapou com vida, mas o horror permanece
- "madness": Sucumbiu à loucura
- "death": Morte física
- "transcendence": Transformou-se em algo outro

INSTRUÇÕES:
Escreva o epílogo. Conecte escolhas do jogador ao desfecho.
- Seja definitivo mas ambíguo (estilo Lovecraft).
- Sugira consequências além do entendimento humano.
- Não ofereça choices - o jogo termina aqui.
- worldChanges.gameEnd = true, worldChanges.endingType = "${endingType}".`;
}

function formatMod(value) {
  const mod = Math.floor((value - 10) / 2);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function getTopAttributes(player) {
  const attrs = Object.entries(player.attributes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => `${k.toUpperCase()} ${v} (${formatMod(v)})`);
  return attrs.join(', ');
}

function getRelevantInventory(player, context) {
  if (!context.situation) return player.inventory.slice(0, 5).map(i => i.name).join(', ');
  return player.inventory.slice(0, 5).map(i => i.name).join(', ');
}

function getSkillMod(player, skill) {
  const skillAttrMap = {
    investigation: 'int', occultism: 'int', medicine: 'int', history: 'int',
    nature: 'int', religion: 'int', arcana: 'int',
    stealth: 'des', acrobatics: 'des', sleightOfHand: 'des',
    perception: 'sab', survival: 'sab', insight: 'sab',
    athletics: 'for', intimidation: 'car', persuasion: 'car',
    performance: 'car', deception: 'car', willpower: 'sab'
  };
  const attr = skillAttrMap[skill] || 'int';
  const mod = Math.floor((player.attributes[attr] - 10) / 2);
  const prof = player.skills[skill] ? 2 : 0;
  return mod + prof;
}

function getRelevantLore(player, target) {
  return 'Nenhum conhecimento prévio específico';
}

function formatRecentHistory(history) {
  if (!history || !history.length) return 'Nenhum';
  return history.slice(-3).map((h, i) =>
    `${i + 1}. ${h.action} → ${h.narrative || ''}`
  ).join('\n');
}

function getCombatConditions(player) {
  return player.conditions
    .filter(c => ['injury', 'poisoned', 'stunned', 'grappled'].includes(c.type))
    .map(c => c.name)
    .join(', ') || 'Nenhuma';
}

function getEquippedWeapon(player) {
  const weapon = player.inventory.find(i => i.equipped && i.type === 'weapon');
  return weapon ? `${weapon.name} (${weapon.damage})` : null;
}

export const PromptTemplates = {
  opening: buildOpeningPrompt,
  exploration: buildExplorationPrompt,
  investigation: buildInvestigationPrompt,
  combat: buildCombatPrompt,
  sanity: buildSanityPrompt,
  interlude: buildInterludePrompt,
  finale: buildFinalePrompt
};

export default {
  SYSTEM_PROMPT,
  ...PromptTemplates
};