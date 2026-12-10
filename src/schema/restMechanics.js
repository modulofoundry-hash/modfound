import { spellProgressionForCharacter } from "./spellProgression";
import { buildChargedFeatureList, recoverFeatureUses } from "./featureUses";

function totalLevelOf(character) {
  return (character.classes ?? []).reduce((sum, row) => sum + (Number(row.level) || 0), 0);
}

// Tabela REAL extraída do próprio sistema dnd5e instalado (dnd5e.mjs,
// `DND5E.SPELL_SLOT_TABLE`) -- mesma fonte de verdade que o Foundry usa, pra
// "Espaços de Magia" baterem exatamente com o que apareceria lá. Índice 0 =
// nível conjurador COMBINADO 1 (ver `combinedEffectiveLevel`,
// spellProgression.js). Igual nas duas edições (2014/2024), regra não mudou.
const SPELL_SLOT_TABLE = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

// Magia de Pacto (Bruxo) -- piscina própria, NUNCA combina com a tabela acima
// (`DND5E.pactCastingProgression`, dnd5e.mjs). Chave = nível de Bruxo, valor =
// quantos espaços (o círculo máximo já vem calculado em `pactSpellLevel`,
// spellProgression.js, não precisa duplicar aqui).
const PACT_SLOT_COUNT_TABLE = { 1: 1, 2: 2, 3: 2, 5: 2, 7: 2, 9: 2, 11: 3, 17: 4 };

function valueAtLevel(table, level) {
  const reached = Object.keys(table)
    .map(Number)
    .filter((lvl) => lvl <= level);
  if (!reached.length) return 0;
  return table[Math.max(...reached)] ?? 0;
}

function dieSize(hitDie) {
  return Number(String(hitDie ?? "d6").replace(/\D/g, "")) || 6;
}

// Espaços de magia "normais" (não-Pacto) e de Pacto que o personagem JÁ TEM
// DIREITO no nível atual -- só exibição do MÁXIMO, o gasto vem de
// `character.spellSlotsUsed`/`pactSlotsUsed` (ver EDITABLE_KEYS/onSave em
// FoundrySheetView.jsx, estes dois nunca entram ali -- são gravados direto
// via `onSave`, igual PV/Death Saves).
export function spellSlotsForCharacter(character, classMatches) {
  const progression = spellProgressionForCharacter(character, classMatches);
  const warlockLevel = (character.classes ?? []).reduce(
    (sum, row, index) =>
      classMatches[index]?.classData?.spellcasting?.progression === "pact" ? sum + (Number(row.level) || 1) : sum,
    0,
  );

  const capped = Math.max(0, Math.min(20, progression.combinedEffectiveLevel ?? 0));
  const row = capped >= 1 ? SPELL_SLOT_TABLE[capped - 1] ?? [] : [];
  const circles = row.map((max, i) => ({ level: i + 1, max })).filter((s) => s.max > 0);

  const pactMax = valueAtLevel(PACT_SLOT_COUNT_TABLE, warlockLevel);
  const pact = pactMax > 0 ? { level: progression.pactSpellLevel || 1, max: pactMax } : null;

  return { circles, pact };
}

export function hasAnySpellSlots(character, classMatches) {
  const { circles, pact } = spellSlotsForCharacter(character, classMatches);
  return circles.length > 0 || !!pact;
}

// Dados de Vida disponíveis por ENTRADA de classe (cada uma tem seu próprio
// dado -- d6/d8/d10/d12 -- multiclasse nunca soma tipos diferentes numa pilha
// só). `max` = quantos dados aquela classe já concede (nível da entrada,
// mesma regra usada em computeHitPoints.js); `spent` vem de
// `character.hitDiceSpent[index]`.
export function hitDiceForCharacter(character, classMatches) {
  return (character.classes ?? [])
    .map((row, index) => ({
      index,
      name: row.name,
      hitDie: classMatches[index]?.classData?.hitDie ?? "d6",
      max: Math.max(1, Number(row.level) || 1),
      spent: character.hitDiceSpent?.[index] ?? 0,
    }))
    .filter((d) => d.name);
}

function resetCharges(charges, which) {
  return (charges ?? []).map((c) =>
    which === "short" ? (c.recoverOn === "short" ? { ...c, current: c.max } : c) : { ...c, current: c.max },
  );
}

// Descanso Curto: NÃO cura PV sozinho (isso é o jogador gastando Dados de
// Vida, ver `rollHitDie`/HitDiceModal), mas recupera na hora Magia de Pacto
// (sempre "curto OU longo", regra real das duas edições), toda carga
// marcada "recoverOn: short" e toda feature com cargas automáticas
// (featureUses.js) cujo `uses.recovery` inclua descanso curto.
export function applyShortRest(character, classMatches, raceMatch) {
  const items = buildChargedFeatureList({ character, raceMatch, classMatches, totalLevel: totalLevelOf(character) });
  return {
    pactSlotsUsed: 0,
    charges: resetCharges(character.charges, "short"),
    featureUses: recoverFeatureUses(character.featureUses, items, "sr"),
  };
}

// Descanso Longo: cura PV cheio, reseta TODOS os espaços de magia (normais +
// Pacto), toda carga (curto E longo, inclusive automáticas de featureUses.js),
// e recupera Dados de Vida pela regra da edição do personagem -- 2014:
// metade do TOTAL de dados (arredonda pra cima, mínimo 1); 2024: TODOS os
// gastos (mudança de regra real, confirmada, não é simplificação). Recupera
// primeiro os dados de MAIOR tamanho (a regra deixa o jogador escolher; aqui
// é automático, então prioriza o mais generoso) até o nº calculado acabar.
export function applyLongRest(character, classMatches, hpMax, raceMatch) {
  const dice = hitDiceForCharacter(character, classMatches);
  const totalMax = dice.reduce((sum, d) => sum + d.max, 0);
  const totalSpent = dice.reduce((sum, d) => sum + d.spent, 0);
  const recoverCount =
    character.rulesMode === "2024" ? totalSpent : Math.min(totalSpent, Math.max(1, Math.ceil(totalMax / 2)));

  const order = [...dice].filter((d) => d.spent > 0).sort((a, b) => dieSize(b.hitDie) - dieSize(a.hitDie));
  const hitDiceSpent = { ...(character.hitDiceSpent ?? {}) };
  let remaining = recoverCount;
  for (const d of order) {
    if (remaining <= 0) break;
    const recover = Math.min(d.spent, remaining);
    hitDiceSpent[d.index] = d.spent - recover;
    remaining -= recover;
  }

  const items = buildChargedFeatureList({ character, raceMatch, classMatches, totalLevel: totalLevelOf(character) });
  return {
    hp: { ...character.hp, value: hpMax },
    spellSlotsUsed: {},
    pactSlotsUsed: 0,
    charges: resetCharges(character.charges, "long"),
    hitDiceSpent,
    featureUses: recoverFeatureUses(character.featureUses, items, "lr"),
  };
}
