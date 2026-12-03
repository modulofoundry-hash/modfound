import classesData from "../data/content/classes.json";

// Mesma lógica de spellEditions.js (DUAL_EDITION_SPELL_NAMES) aplicada a classe --
// achado no Samurai X (homebrew, só existe como "rules":"2014", nunca ganhou uma
// reedição 2024): o filtro estrito de `allClasses` em CharacterCreationWizard/
// LevelUpWizard (`c.rules === character.rulesMode`) escondia a classe inteira pra
// qualquer personagem com rulesMode="2024", mesmo não existindo nenhuma versão
// 2024 alternativa pra mostrar em vez dela. Só as 13 classes oficiais (Artificer,
// Barbarian, Bard, Cleric, Druid, Fighter, Monk, Paladin, Ranger, Rogue, Sorcerer,
// Warlock, Wizard) têm as DUAS edições de verdade no banco -- fora essas, uma
// classe deve aparecer independente do rulesMode escolhido.
function buildDualEditionClassNames(allClasses) {
  const byName = new Map();
  for (const c of allClasses) {
    if (!byName.has(c.name)) byName.set(c.name, new Set());
    byName.get(c.name).add(c.rules);
  }
  const dual = new Set();
  for (const [name, rulesSet] of byName) if (rulesSet.size > 1) dual.add(name);
  return dual;
}

const DUAL_EDITION_CLASS_NAMES = buildDualEditionClassNames(classesData);

export function isClassRulesCompatible(cls, rulesMode) {
  return cls.rules === rulesMode || !DUAL_EDITION_CLASS_NAMES.has(cls.name);
}
