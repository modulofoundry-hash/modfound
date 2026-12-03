// Calcula a CA seguindo a regra real (base 10+Destreza / fórmula de armadura / traços
// especiais de classe e raça), pesquisado e catalogado nesta sessão. Dado curado (tabela
// de nome→fórmula), não regex genérico -- mesma filosofia do resto do banco de conteúdo.
// Bladesinging fica de fora de propósito: é bônus de ATIVAÇÃO (bônus action, dura 1
// minuto), não defesa passiva sempre ligada como os outros -- automatizar como "sempre
// ativo" mostraria CA errada na maior parte do tempo.
import { featName, featRules } from "../schema/character";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

function abilityMods(abilities) {
  const mods = {};
  for (const key of ABILITIES) mods[key] = Math.floor(((abilities?.[key] ?? 10) - 10) / 2);
  return mods;
}

// `allowedArmor`: [] = só sem armadura nenhuma; ["light"] = sem armadura OU leve.
// `requiresNoShield`: true = ter escudo equipado desliga o traço inteiro (não só o +2).
const CLASS_AC_OVERRIDES = [
  { className: "Barbarian", level: 1, allowedArmor: [], requiresNoShield: false, value: (m) => 10 + m.dex + m.con },
  { className: "Monk", level: 1, allowedArmor: [], requiresNoShield: true, value: (m) => 10 + m.dex + m.wis },
  { className: "Pugilist", level: 1, allowedArmor: ["light"], requiresNoShield: true, value: (m) => 12 + m.con },
  { subclassName: "Draconic Bloodline", rules: "2014", level: 1, allowedArmor: [], requiresNoShield: false, value: (m) => 13 + m.dex },
  { subclassName: "Draconic Sorcery", rules: "2024", level: 3, allowedArmor: [], requiresNoShield: false, value: (m) => 10 + m.dex + m.cha },
  { subclassName: "College of Dance", rules: "2024", level: 3, allowedArmor: [], requiresNoShield: true, value: (m) => 10 + m.dex + m.cha },
];

// Raças com Armadura Natural -- todas tratadas como "piso" (comparadas contra a fórmula
// de armadura equipada, vence a maior), inclusive Tortle: se o jogador equipar algo
// mesmo assim, não travamos, só comparamos.
const RACE_AC_OVERRIDES = [
  { raceNamePrefix: "Tortle", value: () => 17 },
  { raceNamePrefix: "Lizardfolk", value: (m) => 13 + m.dex },
  { raceNamePrefix: "Locathah", value: (m) => 12 + m.dex },
  { raceNamePrefix: "Loxodon", value: (m) => 12 + m.con },
  { raceNamePrefix: "Bearfolk", value: (m) => 13 + m.dex },
  { raceNamePrefix: "Autognome", value: (m) => 13 + m.dex },
  { raceNamePrefix: "Thri-kreen", value: (m) => 13 + m.dex },
];

// Bônus fixo que soma por cima de qualquer base (armadura, override, ou padrão).
const RACE_AC_ADDONS = [{ raceNamePrefix: "Warforged", value: () => 1 }];

// Bônus fixos concedidos por uma escolha (classChoices) em vez de raça/classe/
// equipamento direto -- mesma tabela curada, só que lida contra `classChoices`
// (achatado por categoria, ver useClassChoices.js). `condition` recebe o
// resultado de `findEquipped` (armadura equipada de verdade, não o override
// racial) porque a regra real ("enquanto vestindo armadura") fala do item
// físico, não da CA final calculada.
const CLASS_CHOICE_AC_BONUSES = [
  // Estilo de Luta "Defense" -- +1 CA enquanto vestindo armadura (qualquer
  // peso). Nome idêntico nas duas edições (2014 optionalfeature / 2024 feat
  // subtype "fightingStyle"); "Defense Style" é o nome órfão que sobrou da
  // extração do 5etools em phb-2024-optionalfeatures.json (o slot 2024 de
  // verdade usa feats.json, mas cobrimos os dois por segurança).
  {
    category: "fightingStyle",
    names: ["Defense", "Defense Style"],
    condition: ({ armor }) => !!armor,
    value: () => 1,
  },
];

// Bônus fixo concedido por TALENTO (`character.feats`, não `classChoices`) --
// achado na auditoria de talentos, Lote 69 (nov/2026): Dual Wielder 2014 tem
// "+1 CA enquanto empunhando uma arma corpo-a-corpo SEPARADA em cada mão",
// mesmo molde do Defense Style acima (nunca tinha tabela equivalente pra
// talento), só que a condição aqui é "2+ armas corpo-a-corpo de uma mão só
// equipadas" em vez de "armadura equipada". SÓ a versão 2014 tem esse bônus
// -- a 2024 trocou a mecânica inteira (ataque extra de bônus action), por
// isso `rules` aqui filtra a edição, diferente de CLASS_CHOICE_AC_BONUSES
// (que não precisa, fighting styles não duplicam nome entre edições).
const FEAT_AC_BONUSES = [
  {
    name: "Dual Wielder",
    rules: "2014",
    condition: ({ oneHandedMeleeWeaponsEquipped }) => oneHandedMeleeWeaponsEquipped >= 2,
    value: () => 1,
  },
];

// Medium Armor Master (achado na auditoria de talentos, Lote 89, nov/2026):
// "pode somar 3 em vez de 2 na CA com armadura média, se Destreza 16+" --
// mecânica IDÊNTICA nas duas edições. Diferente das tabelas acima
// (bônus FLAT que soma independente de quem ganhou a base), este NÃO pode
// ser um add-on separado: ele só faz sentido quando a fórmula da própria
// ARMADURA é quem está valendo como base (ex: um Tortle de armadura média
// equipada mas usando a Armadura Natural 17 fixa não ganha nada daqui,
// porque não está "usando" o cap de Destreza da armadura pra CA alguma).
// Por isso entra ANTES da escolha de candidato, embutido no próprio valor
// da fórmula de armadura. Toda armadura média deste banco tem `dexCap: 2`
// (conferido em equipment.json, nenhuma exceção), então não precisa achar o
// nome exato de qual armadura -- só elevar o teto de 2 pra 3.
function hasMediumArmorMaster(character) {
  return (character.feats ?? []).some((f) => featName(f) === "Medium Armor Master");
}

// Mesma ideia, mas pra `character.animalEnhancementChoices` (Simic Hybrid --
// mecanismo dedicado, não `classChoices`, ver animalEnhancement.js).
const ANIMAL_ENHANCEMENT_AC_BONUSES = [
  // Carapace -- +1 CA quando NÃO estiver de armadura pesada.
  {
    names: ["Carapace (GGR)"],
    condition: ({ armor }) => !armor || armor.armorType !== "heavy",
    value: () => 1,
  },
];

function matchesName(entryName, characterName) {
  if (!characterName) return false;
  if (entryName && characterName === entryName) return true;
  return false;
}
function matchesPrefix(prefix, characterName) {
  return !!characterName && characterName.startsWith(prefix);
}

function findRaceOverride(character) {
  return RACE_AC_OVERRIDES.find(
    (r) => matchesName(r.raceName, character.race) || (r.raceNamePrefix && matchesPrefix(r.raceNamePrefix, character.race))
  );
}
function findRaceAddon(character) {
  return RACE_AC_ADDONS.find((r) => r.raceNamePrefix && matchesPrefix(r.raceNamePrefix, character.race));
}

function findClassOverride(character) {
  for (const row of character.classes ?? []) {
    for (const rule of CLASS_AC_OVERRIDES) {
      if (rule.rules && rule.rules !== (rule.subclassName ? row.subclassRules : row.rules)) continue;
      if (rule.className && row.name === rule.className && row.level >= rule.level) return rule;
      if (rule.subclassName && row.subclass === rule.subclassName && row.level >= rule.level) return rule;
    }
  }
  return null;
}

// `armor`: item de armadura MUNDANA (`foundryType:"equipment"`, fórmula própria
// ac/dexCap) equipado, se houver. `hasShield`: true se HOUVER algum escudo equipado --
// tanto mundano (`foundryType:"equipment", armorType:"shield"`) quanto mágico "de
// encantamento" (`foundryType:"magicItem", category:"shield"`, ex: +1 Shield, Repulsion
// Shield) -- achado numa auditoria de CA (set/2026): esse 2º formato nunca tinha sido
// reconhecido aqui, então NENHUM escudo mágico desse padrão concedia nem o +2 base,
// mesmo os que já tinham `armorBonus` preenchido certo (ex: Repulsion Shield). O bônus
// mágico numérico em cima (se houver) soma à parte, via `magicAcBonus` -- esta função só
// decide "hasShield sim/não" pro +2 base.
function findEquipped(character, equipmentData) {
  const equippedNames = new Set(
    (character.equipment ?? []).filter((e) => e.equipped && e.name).map((e) => e.name.trim().toLowerCase())
  );
  let armor = null;
  let hasShield = false;
  for (const item of equipmentData ?? []) {
    if (!equippedNames.has((item.name ?? "").toLowerCase())) continue;
    if (item.foundryType === "equipment" && item.armorType) {
      if (item.armorType === "shield") hasShield = true;
      else armor = item;
    } else if (item.foundryType === "magicItem" && item.category === "shield") {
      hasShield = true;
    }
  }
  // Conta QUANTAS armas corpo-a-corpo de uma mão só (sem "two" em `properties`)
  // estão equipadas -- só usado pela condição de Dual Wielder 2014 (achado na
  // auditoria de talentos, Lote 69). Soma `quantity` (não só presença por
  // NOME, diferente de armor/hasShield acima) -- dual wielding é comum com
  // DUAS CÓPIAS da mesma arma (ex: "2x Adaga"), que `equippedNames` (Set)
  // nunca distinguiria de 1 cópia só.
  const equipmentByName = new Map((equipmentData ?? []).map((item) => [(item.name ?? "").toLowerCase(), item]));
  let oneHandedMeleeWeaponsEquipped = 0;
  for (const entry of character.equipment ?? []) {
    if (!entry.equipped || !entry.name) continue;
    const item = equipmentByName.get(entry.name.trim().toLowerCase());
    if (item?.foundryType === "weapon" && item.weaponType?.endsWith("M") && !(item.properties ?? []).includes("two")) {
      oneHandedMeleeWeaponsEquipped += Math.max(1, entry.quantity ?? 1);
    }
  }
  return { armor, hasShield, oneHandedMeleeWeaponsEquipped };
}

// Bônus de CA de item mágico "avulso" (soma em cima de QUALQUER armadura, ex: Anel de
// Proteção) -- achado na unificação do banco de equipamento (set/2026): item
// `foundryType:"magicItem"` com `armorBonus` numérico nunca era somado na CA, porque o
// catálogo antigo (110 itens, só arma/armadura de PHB) nunca tinha item mágico algum.
// Sintonia exigida (`requiresAttunement`) só conta se o jogador marcou "Sintonizado"
// no item (`character.equipment[].attuned`, mesmo campo que `StepEquipamento.jsx` já
// usa) -- item que exige sintonia mas não foi sintonizado não concede o bônus.
// `entry.armorBonus` hoje cobre tanto item com bônus plano autorado (Ring of Protection)
// quanto o padrão de encantamento "+X Shield"/"+X Armor" do DMG 2024, cujo número é
// extraído do próprio NOME em `flatten-equipment-entry.mjs` (não dava pra ler a Active
// Effect genericamente sem risco de inventar valor errado).
function magicAcBonusParts(character, equipmentData) {
  const equippedByName = new Map(
    (character.equipment ?? []).filter((e) => e.equipped && e.name).map((e) => [e.name.trim().toLowerCase(), e])
  );
  // O MESMO nome de item pode existir mais de 1 vez no catálogo (reimpressão 2014/2024,
  // ex: "Ring of Protection" em DMG e XDMG, ambos armorBonus:1) -- contar cada NOME
  // equipado só 1 vez evita dobrar o bônus quando as duas edições batem no mesmo
  // `character.equipment[].name`, igual `findEquipped` já faz pra armadura (última
  // correspondência substitui, nunca soma duas).
  const countedNames = new Set();
  const parts = [];
  for (const item of equipmentData ?? []) {
    if (item.foundryType !== "magicItem" || typeof item.armorBonus !== "number") continue;
    const key = (item.name ?? "").toLowerCase();
    const equipped = equippedByName.get(key);
    if (!equipped || countedNames.has(key)) continue;
    if (item.requiresAttunement && !equipped.attuned) continue;
    countedNames.add(key);
    parts.push({ label: item.name, value: item.armorBonus });
  }
  return parts;
}

function armorFormula(armor, mods, dexCapBoost = 0) {
  if (!armor) return null;
  const dexCap = armor.dexCap == null ? null : armor.dexCap + (armor.armorType === "medium" ? dexCapBoost : 0);
  const capped = dexCap == null ? mods.dex : Math.min(mods.dex, dexCap);
  return armor.ac + capped;
}

// Detalhamento completo -- `{ total, parts: [{label, value}] }` -- usado pelo tooltip
// clicável da CA (FoundrySheetView.jsx/WizardSummary, site e app) pra mostrar exatamente
// de onde cada ponto vem. `computeArmorClass` (abaixo) é só um atalho que devolve
// `.total`, mesma assinatura de sempre pros chamadores que só querem o número.
export function computeArmorClassBreakdown(character, { equipmentData }) {
  const mods = abilityMods(character.abilities);
  const { armor, hasShield, oneHandedMeleeWeaponsEquipped } = findEquipped(character, equipmentData);
  const classOverride = findClassOverride(character);
  const raceOverride = findRaceOverride(character);
  const raceAddon = findRaceAddon(character);
  // Escudo sempre soma +2 quando equipado -- a única coisa que `requiresNoShield`
  // afeta é se a fórmula do traço de classe entra como candidata, não o bônus do
  // escudo em si (que continua valendo em cima de base/armadura/raça).
  const classBlockedByShield = !!classOverride?.requiresNoShield && hasShield;
  // Sem armadura, o traço de classe SEMPRE entra como candidato (não depende de
  // `allowedArmor` -- essa lista só restringe QUAL armadura VESTIDA é compatível,
  // "sem armadura nenhuma" é sempre compatível com qualquer traço). Com armadura
  // equipada, só entra se o tipo dela estiver na lista permitida.
  const classAllowed = !!classOverride && !classBlockedByShield && (!armor || classOverride.allowedArmor.includes(armor.armorType));

  // Base: candidatos disputam por Math.max, mas o tooltip só deve mostrar QUEM
  // venceu (não uma lista confusa de "candidatos perdedores") -- reduce em vez de
  // Math.max solto, pra guardar o rótulo junto do valor vencedor.
  const baseCandidates = [];
  if (armor) {
    const dexCapBoost = hasMediumArmorMaster(character) ? 1 : 0;
    baseCandidates.push({ label: `Armadura (${armor.name})`, value: armorFormula(armor, mods, dexCapBoost) });
  }
  else baseCandidates.push({ label: "Sem armadura (10 + mod. Destreza)", value: 10 + mods.dex });
  if (raceOverride) baseCandidates.push({ label: `Traço racial: ${character.race}`, value: raceOverride.value(mods) });
  if (classAllowed) {
    const label = classOverride.className ? `Defesa de classe: ${classOverride.className}` : `Defesa de subclasse: ${classOverride.subclassName}`;
    baseCandidates.push({ label, value: classOverride.value(mods) });
  }
  const base = baseCandidates.reduce((best, candidate) => (candidate.value > best.value ? candidate : best));

  const parts = [base];
  if (hasShield) parts.push({ label: "Escudo (base)", value: 2 });
  if (raceAddon) parts.push({ label: `Traço racial: ${character.race}`, value: raceAddon.value(mods) });

  const equipped = { armor, hasShield, oneHandedMeleeWeaponsEquipped };
  const chosenNames = new Set((character.classChoices ?? []).map((c) => c.name));
  for (const bonus of CLASS_CHOICE_AC_BONUSES) {
    if (!bonus.names.some((n) => chosenNames.has(n))) continue;
    if (!bonus.condition(equipped)) continue;
    parts.push({ label: bonus.names[0], value: bonus.value(mods) });
  }

  for (const bonus of FEAT_AC_BONUSES) {
    const has = (character.feats ?? []).some((f) => featName(f) === bonus.name && featRules(f) === bonus.rules);
    if (!has || !bonus.condition(equipped)) continue;
    parts.push({ label: bonus.name, value: bonus.value(mods) });
  }

  const enhancementNames = new Set((character.animalEnhancementChoices ?? []).map((c) => c.name));
  for (const bonus of ANIMAL_ENHANCEMENT_AC_BONUSES) {
    if (!bonus.names.some((n) => enhancementNames.has(n))) continue;
    if (!bonus.condition(equipped)) continue;
    parts.push({ label: bonus.names[0], value: bonus.value(mods) });
  }

  parts.push(...magicAcBonusParts(character, equipmentData));

  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return { total, parts };
}

export function computeArmorClass(character, options) {
  return computeArmorClassBreakdown(character, options).total;
}
