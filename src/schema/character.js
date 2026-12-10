export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

export const ABILITY_LABELS = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

export const SKILLS = [
  { id: "acr", label: "Acrobacia", ability: "dex" },
  { id: "ani", label: "Adestrar Animais", ability: "wis" },
  { id: "arc", label: "Arcanismo", ability: "int" },
  { id: "ath", label: "Atletismo", ability: "str" },
  { id: "dec", label: "Enganação", ability: "cha" },
  { id: "his", label: "História", ability: "int" },
  { id: "ins", label: "Intuição", ability: "wis" },
  { id: "itm", label: "Intimidação", ability: "cha" },
  { id: "inv", label: "Investigação", ability: "int" },
  { id: "med", label: "Medicina", ability: "wis" },
  { id: "nat", label: "Natureza", ability: "int" },
  { id: "prc", label: "Percepção", ability: "wis" },
  { id: "prf", label: "Atuação", ability: "cha" },
  { id: "per", label: "Persuasão", ability: "cha" },
  { id: "rel", label: "Religião", ability: "int" },
  { id: "slt", label: "Prestidigitação", ability: "dex" },
  { id: "ste", label: "Furtividade", ability: "dex" },
  { id: "sur", label: "Sobrevivência", ability: "wis" },
];

// "2014" = PHB clássico (raça dá bônus de atributo), "2024" = PHB revisado
// (antecedente dá bônus de atributo). Raça/antecedente/subclasse/feat da
// edição "errada" continuam disponíveis pro personagem (só sem o bônus de
// atributo se for a fonte errada) — só CLASSE é filtrada de verdade por modo.
export const RULES_MODES = [
  { id: "2014", label: "2014 (Player's Handbook clássico)" },
  { id: "2024", label: "2024 (Player's Handbook revisado)" },
];

// Idiomas de verdade do sistema dnd5e instalado no Foundry — extraído direto
// de `DND5E.languages` (systems/dnd5e/dnd5e.mjs) + `lang/en.json`, não
// inventado de cabeça. Mantido em inglês (mesmo padrão de nomes próprios já
// usado em raça/feat/magia no banco — só categoria mecânica genérica, tipo
// perícia, é traduzida). Lista achatada: os 10 "standard" + todos os
// "exotic" (incluindo Druidic/Thieves' Cant, a pedido do usuário — mesmo
// sendo idioma normalmente concedido por feature de classe própria, não custa
// deixar disponível aqui também) + os 4 dialetos de Primordial (Foundry
// modela cada um como idioma selecionável à parte, além do "Primordial" genérico).
export const LANGUAGES = [
  "Common", "Draconic", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc", "Common Sign Language",
  "Aarakocra", "Abyssal", "Celestial", "Deep Speech", "Druidic", "Gith", "Gnoll", "Infernal", "Primordial", "Aquan", "Auran", "Ignan", "Terran", "Sylvan", "Thieves' Cant", "Undercommon",
];

// PV/CA não vêm sincronizados do Foundry (reverseCharacter.js não manda esses campos de
// volta pro site hoje) — por decisão do usuário, viram campos MANUAIS aqui: o jogador
// preenche à mão, sem refletir o estado real do Foundry. (`conditions` continua no
// personagem, mas o site não tem mais tela pra ele: as condições são do app.)

export const SIZE_LABELS = {
  T: "Minúsculo",
  S: "Pequeno",
  M: "Médio",
  L: "Grande",
  H: "Enorme",
  G: "Descomunal",
};

export const ALIGNMENTS = [
  "Leal e Bom",
  "Neutro e Bom",
  "Caótico e Bom",
  "Leal e Neutro",
  "Neutro",
  "Caótico e Neutro",
  "Leal e Mau",
  "Neutro e Mau",
  "Caótico e Mau",
];

// Visão no Escuro não vem como campo estruturado no banco (só existe como
// TRAÇO em texto: "Darkvision"/"Superior Darkvision", descrição tipo "...
// within 60 feet of you..." ou "...range of 60 feet.") — extrai o número da
// descrição em vez de exigir que o jogador digite de cabeça o que a Raça já
// concede. Só Visão no Escuro por enquanto: nenhuma raça do banco atual
// concede Cegueira/Tremorsentido/Visão Verdadeira (ver [[project_out_of_service]]).
export function deriveDarkvisionFeet(traits) {
  const trait = (traits ?? []).find((t) => /darkvision/i.test(t.name ?? ""));
  const match = trait?.description?.match(/(\d+)\s*(?:pés|feet|ft)/i);
  return match ? Number(match[1]) : 0;
}

// Tamanho que muda SOZINHO com o nível total do personagem (ex: Verdan — Pequeno
// até o 4º nível, Médio a partir do 5º), sem escolha do jogador — mesmo mecanismo
// que o Foundry já resolve nativamente via Size advancement por degrau
// (buildRaceItem.js). `sizeProgression` é `[{level, size}]` ordenado crescente por
// nível; devolve o tamanho do degrau mais alto cujo `level` ainda está <= o nível
// total atual (nível 0 sempre serve de piso). `null`/vazio = raça não usa esse
// mecanismo, chamador cai pro campo `size` normal.
export function resolveProgressiveSize(sizeProgression, totalLevel) {
  if (!Array.isArray(sizeProgression) || !sizeProgression.length) return null;
  let current = sizeProgression[0].size;
  for (const step of sizeProgression) {
    if ((step.level ?? 0) > totalLevel) break;
    current = step.size;
  }
  return current;
}

// `character.feats` guardava só o NOME (string) -- sem jeito de saber a
// EDIÇÃO quando o mesmo nome existe em 2014 e 2024 com mecânica DIFERENTE
// (achado na auditoria de talentos, nov/2026: Great Weapon Master e
// Sharpshooter mudaram de mecânica inteira entre as edições, mas o site não
// tinha como saber qual delas o personagem tinha de verdade). Agora cada
// entrada é `{name, rules}`; estas duas funções aceitam TAMBÉM o formato
// antigo (string solta) pra não quebrar personagem já salvo no Firestore --
// nunca precisou de migração retroativa de dado, só leitura tolerante aos
// dois formatos daqui pra frente.
export function featName(entry) {
  return typeof entry === "string" ? entry : (entry?.name ?? "");
}
export function featRules(entry) {
  return typeof entry === "string" ? undefined : entry?.rules;
}

// Resistência a dano (achado na auditoria de talentos, Lote 52, nov/2026):
// `resistances`/`resistanceChoice` existem no banco de Raça e Talento há
// tempos (ex: Dwarf "poison" fixo; Dragonborn escolhe 1 de 5), o módulo
// Foundry já resolve certo via Trait Advancement nativo
// (buildRaceItem.js/buildFeatItem.js) -- mas NINGUÉM no site/app lia esse
// campo pro personagem JOGADOR (só NPC tinha resistência, texto livre). Fixo
// nunca precisa de escolha (sempre concedido) -- computado direto da
// Raça/Talento batido, sem gravar nada em `character`. Escolha vem de
// `character.raceResistancePicks` (raça, overwrite -- só existe 1 raça por
// vez) e `character.featGrants[nome].resistances` (talento, mesmo rastreio
// de fonte que já existe pra perícia/ferramenta -- limpa sozinho ao remover
// o talento, ver revertFeatGrants).
export function resolveCharacterResistances(character, raceMatch, featsData) {
  const types = new Set();
  for (const t of raceMatch?.resistances ?? []) types.add(t);
  if (raceMatch?.resistanceChoice) {
    for (const t of character.raceResistancePicks ?? []) types.add(t);
  }
  for (const entry of character.feats ?? []) {
    const name = featName(entry);
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === name && f.rules === rules)) ||
      featsData.find((f) => f.name === name);
    for (const t of found?.resistances ?? []) types.add(t);
    if (found?.resistanceChoice) {
      for (const t of character.featGrants?.[name]?.resistances ?? []) types.add(t);
    }
  }
  return Array.from(types).sort();
}

// Combina proficiência de armadura de classe + raça + talento numa lista só
// -- achado na auditoria de talentos (nov/2026): a ficha só mostrava a de
// CLASSE (`originalClassMatch.armor`), nunca a concedida por raça (ex: Dwarf
// da Montanha, Githyanki, Hobgoblin) nem por talento (Heavily/Lightly/
// Moderately Armored). Mesmas chaves em inglês de `classData.armor`
// ("light"/"medium"/"heavy"/"shield") -- `feat.armor` foi corrigido de
// português pra essa mesma convenção junto com esta função.
export function resolveArmorProficiencies(character, originalClassMatch, raceMatch, featsData) {
  const types = new Set(originalClassMatch?.armor ?? []);
  for (const t of raceMatch?.armor ?? []) types.add(t);
  for (const entry of character.feats ?? []) {
    const name = featName(entry);
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === name && f.rules === rules)) ||
      featsData.find((f) => f.name === name);
    for (const t of found?.armor ?? []) types.add(t);
  }
  return Array.from(types);
}

// Mesma ideia, pra proficiência de ARMA fixa (categoria/nomeada/frase-filtro)
// de classe + raça + talento -- achado no Lote 89 (nov/2026) junto com o novo
// campo `feat.weapons` (Martial Weapon Training 2024, só talento 2024 que
// concede categoria inteira direto, sem escolha). NÃO inclui
// `character.weaponProficiencies` de propósito -- isso é escolha ABERTA
// (Weapon Master/Hobgoblin) já mostrada à parte na aba Talentos, não cabe
// aqui (mesmo corte que a caixa "Armas" já fazia antes, só estendendo pra
// raça/talento fixos).
export function resolveWeaponProficiencyEntries(character, originalClassMatch, raceMatch, featsData) {
  const entries = new Set(originalClassMatch?.weapons ?? []);
  for (const t of raceMatch?.weapons ?? []) entries.add(t);
  for (const entry of character.feats ?? []) {
    const name = featName(entry);
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === name && f.rules === rules)) ||
      featsData.find((f) => f.name === name);
    for (const t of found?.weapons ?? []) entries.add(t);
  }
  return Array.from(entries);
}

// Bônus fixo de Deslocamento por talento (`feat.speed`, pés) -- achado no
// Lote 105 (nov/2026, Speedy) e generalizado no Lote 115 ao achar um SEGUNDO
// talento com o mesmo tipo de bônus (Transmuted Anatomy, Arcana Unleashed):
// o badge de Deslocamento na ficha lia `raceMatch.speed` puro, sem nenhum
// mecanismo de bônus (diferente de Sentidos, que já tem campo editável
// próprio -- `SensesInput.jsx` já avisa "ajuste aqui se algum Talento
// conceder mais", então Blindsight do Skulker não precisa de nada novo). Só
// soma no "walk" (regra real: "seu Deslocamento" = só o de andar, não
// voo/natação/etc) -- preserva o formato número cru OU objeto `{walk,...}`
// que `raceMatch.speed` já pode ter (ver formatSpeed.js). Edition-aware igual
// resolveArmorProficiencies/resolveWeaponProficiencyEntries, pra não somar 2x
// se algum talento futuro tiver edições com bônus diferentes.
function featSpeedBonus(character, featsData) {
  let bonus = 0;
  for (const entry of character.feats ?? []) {
    const name = featName(entry);
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === name && f.rules === rules)) ||
      featsData.find((f) => f.name === name);
    bonus += found?.speed ?? 0;
  }
  return bonus;
}
export function resolveSpeed(character, raceMatch, featsData) {
  const base = raceMatch?.speed;
  const bonus = featSpeedBonus(character, featsData);
  if (base == null || !bonus) return base;
  if (typeof base === "number") return base + bonus;
  return { ...base, walk: (base.walk ?? 30) + bonus };
}

export function createEmptyCharacter() {
  return {
    name: "",
    imageUrl: "",
    tokenImageUrl: "",
    rulesMode: "",
    alignment: "",
    race: "",
    // Guarda a edição do item de verdade CLICADO (não dá pra inferir do
    // rulesMode, já que raça/antecedente/subclasse podem ser da edição
    // "errada" de propósito) — sem isso, o módulo não teria como saber qual
    // das duas "Human"/"Life Domain" etc. (mesmo nome, edições diferentes)
    // foi escolhida de verdade na hora de buscar o Item.
    raceRules: "",
    size: "",
    // Bônus de atributo aplicado pela Raça (2014) — `{atributo: quantidade}`
    // ou `null` se ainda não aplicado. Guardado (em vez de só somar direto em
    // `abilities` e esquecer) pra dar pra REVERTER ao trocar de raça ou
    // reaplicar sem dobrar (ver applyAbilityBonusFor/revertAbilityBonusFor em
    // useCharacterAppliers.js).
    raceAbilityBonusPicks: null,
    // Escolha do traço "Variable Trait" (Custom Lineage, TCE) -- raça com
    // `variableTrait` no banco concede UMA de duas opções heterogêneas
    // (Visão no Escuro OU perícia à escolha), nunca as duas. `""` = ainda não
    // escolheu; string = `key` da opção escolhida (ex: "darkvision"/"skill").
    // Mesmo espírito de `raceAbilityBonusPicks` (ligado à RAÇA, revertido ao
    // trocar — ver pickRace/pickRaceVariableTrait em CharacterCreationWizard.jsx),
    // mas aqui não há bônus pra reverter, só a escolha em si — "darkvision"
    // sobrescreve `senses.darkvision` direto (reversível, é só um número),
    // "skill" reaproveita o `skillChoice` da opção (mesma limitação já aceita
    // de raça/antecedente em geral: a perícia já aplicada não é desfeita
    // sozinha ao trocar de opção, ver useCharacterAppliers.js/applySkills).
    raceVariableTraitChoice: "",
    // Vedalken (GGR) "Tireless Precision" (e qualquer raça futura com
    // `checkBonusOnChoice`, mesmo padrão genérico no banco) -- qual perícia/
    // ferramenta ESPECIFICAMENTE a raça concedeu via skillChoice/toolChoice
    // ganha o bônus extra (`system.skills.<key>.bonuses.check`/
    // `system.tools.<key>.bonuses.check` no Foundry, ver buildCharacter.js).
    // Campo DEDICADO (em vez de reaproveitar skillProficiencies/
    // toolProficiencies) porque esses dois são arrays achatados sem rastreio
    // de fonte -- depois do jogador escolher a perícia no ChoicePicker não
    // dava pra saber DEPOIS que foi essa escolha específica que deveria
    // ganhar o bônus (e não outra perícia proficiente por qualquer outro
    // motivo). `null` = raça atual não concede isso ou ainda não escolheu;
    // `{skill, formula}`/`{tool, formula}` = escolha já aplicada (ver
    // applyRaceSkillCheckBonus/applyRaceToolCheckBonus em
    // useCharacterAppliers.js). Ligado à RAÇA -- revertido ao trocar, mesmo
    // espírito de raceVariableTraitChoice acima (ver pickRace).
    raceSkillCheckBonus: null,
    raceToolCheckBonus: null,
    // Escolha de resistência a dano da Raça (ex: Dragonborn — 1 de 5 tipos),
    // ver resolveCharacterResistances acima. Ligada à RAÇA — resetada ao
    // trocar, mesmo espírito de raceSkillCheckBonus/raceToolCheckBonus.
    raceResistancePicks: [],
    background: "",
    backgroundRules: "",
    // Mesma ideia de raceAbilityBonusPicks, mas pro Antecedente (2024).
    backgroundAbilityBonusPicks: null,
    // Talento de Origem escolhido À MÃO em vez do padrão do Antecedente
    // (regra "Customizing Your Origin", PHB 2024 — o jogador pode manter o
    // talento padrão do antecedente OU trocar por qualquer outro talento de
    // origem). `null` = usa o padrão (`backgroundMatch.originFeat`); string =
    // nome do talento escolhido no lugar. O NOME ativo (padrão ou trocado)
    // sempre está espelhado em `feats[]` também — este campo só existe pra
    // StepAntecedente saber qual estado mostrar e pra `pickBackground`/
    // `pickOriginFeat` saberem qual entrada de `feats[]` remover ao trocar.
    originFeatOverride: null,
    // `hpRolls[i]` = escolha de PV do nível i+1 dessa entrada de classe:
    // ausente = média (padrão, retrocompatível — ficha antiga sem esse campo
    // continua igual), "avg" = média escolhida conscientemente, "pending" =
    // jogador pediu rolagem mas o Foundry ainda não rolou, número = já
    // resolvido (rolado de verdade no Foundry, ou lido de volta de lá).
    // `rules` (edição REAL dessa classe) só é preenchido pelo módulo no
    // "Enviar pro site" (ver reverseCharacter.js) -- o wizard de criação nunca
    // escreve isso, já que ali toda classe nova é sempre da mesma edição do
    // personagem (`rulesMode`). Existe só pra multiclasse editada direto no
    // Foundry com classes de edição diferente não perder a edição da classe
    // que não é a original no round-trip.
    classes: [{ name: "", rules: "", subclass: "", subclassRules: "", level: 1, hpRolls: [] }],
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    skillProficiencies: [],
    skillExpertise: [],
    toolProficiencies: [],
    languages: [],
    // O Foundry não deriva sentido nenhum (nem Visão no Escuro de raça)
    // sozinho — mesmo arrastando a raça pelo assistente oficial, o Item de
    // Visão no Escuro não carrega automação nenhuma, é campo manual na ficha
    // (confirmado testando direto no compêndio). Precisa desse campo aqui pro
    // jogador preencher, senão fica sempre 0/vazio no personagem sincronizado.
    senses: { darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0, units: "ft", special: "" },
    currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
    equipment: [],
    feats: [],
    // Escolha de cada slot de Melhoria de Atributo (ASI) por classe+nível —
    // `assignments` mapeia chip da melhoria ("a"/"b") pro atributo de destino
    // (arrastado na etapa Melhorias); `feat` é o nome do talento escolhido
    // quando `choice === "feat"`. Ver StepMelhorias.jsx.
    abilityImprovements: [],
    // Escolhas de "pool que cresce por nível" da classe/subclasse (Fighting
    // Style, Metamagic, Eldritch Invocations, Maneuvers, Infusões) — lista
    // achatada, sem classIndex/nível (mesmo formato de `feats`, que também não
    // guarda de onde veio): quantos slots estão abertos é recalculado a partir
    // de `classesData`/`subclassesData` (campo `optionalFeatureChoices`) + nível
    // atual da classe, não precisa persistir isso. Ver StepEscolhasDeClasse.jsx.
    classChoices: [],
    // Weapon Mastery (2024, XPHB) — quais armas o personagem tem mastery ativa,
    // achatada por slot (1 entrada por card do wizard, mesmo padrão de
    // `classChoices`): `source` é o identifier da classe ou "feat", `weapons` é
    // array de chaves de arma do Foundry (ex: "longsword"). Slots disponíveis
    // recalculados a partir de `classesData`/`weaponMasteryChoice` do talento +
    // nível atual, não precisa persistir isso. Ver StepMaestriaDeArma.jsx.
    weaponMasteryChoices: [],
    // Mesmo padrão de weaponMasteryChoices acima, mas pra proficiência ABERTA
    // (Weapon Master 2014, Hobgoblin) -- `sourceKey` "race" ou "feat:<nome>". Ver
    // StepProficienciaDeArma.jsx / utils/weaponProficiency.js.
    weaponProficiencies: [],
    // Animal Enhancement (Simic Hybrid, GGR) — 2 escolhas fixas por PERSONAGEM
    // (não por classe): 1 no nível 1 (pool de 3), 1 no nível 5 (pool de 5, excluindo
    // a do nível 1 de verdade — mecanismo dedicado, não `classChoices`, porque o
    // genérico não sabe excluir entre categorias). `{slotKey, name}` (`slotKey`
    // "level1"/"level5"/"reversed", mesmo padrão de `weaponMasteryChoices`). Ver
    // StepAnimalEnhancement.jsx / utils/animalEnhancement.js.
    animalEnhancementChoices: [],
    // "Lessons of the First Ones" (Invocação Mística, Bruxo 2024) é repetível
    // e cada cópia concede 1 Talento de Origem À ESCOLHA (`subtype:"origin"`,
    // regra: "choose a different Origin feat" a cada cópia) -- mecanismo
    // DEDICADO (não `classChoices`, que só sabe "nome de 1 opção por slot",
    // sem sub-escolha de uma categoria diferente). Lista FLAT, 1 entrada por
    // ocorrência de "Lessons of the First Ones" em `classChoices`, na MESMA
    // ordem em que essas ocorrências aparecem lá -- igual a
    // `weaponMasteryChoices`/`animalEnhancementChoices`, não persiste
    // contagem/disponibilidade, só a escolha (recalculada a cada render
    // contra `classChoices` atual). O nome escolhido aqui é sempre espelhado
    // em `feats[]` também (mesma convenção de `originFeatOverride`), pra
    // `buildCharacter.js` embutir o talento sem precisar de código novo. Ver
    // useLessonsOfTheFirstOnes.js / StepEscolhasDeClasse.jsx.
    lessonsOfTheFirstOnesFeats: [],
    spells: [],
    // Marca um card como snapshot congelado de ANTES de um Level-Up (ver
    // LevelUpWizard.jsx) — continua um card normal (editável, sincronizável
    // com o Foundry), só ganha uma tag visual "Original" na lista. `derivedFrom`
    // é só rastreio (id do personagem que nasceu desta subida), sem uso
    // funcional ainda.
    isOriginal: false,
    derivedFrom: null,
    inspiration: false,
    // PV continua manual (não sincronizado do Foundry) — ver comentário acima.
    hp: { value: 0, max: 0, temp: 0 },
    // CA: `ac` guarda o valor EFETIVO atual (calculado ou editado à mão), `acAuto`
    // controla o modo. Quando `acAuto:true`, o valor é recalculado a cada mudança
    // relevante (atributo/raça/classe/equipamento) via computeArmorClass(); editar o
    // campo na ficha seta `acAuto:false` e "trava" no valor digitado até o jogador
    // pedir explicitamente pra voltar ao automático.
    ac: 10,
    acAuto: true,
    // Mesmo padrão de `ac`/`acAuto` -- `hp.max` guarda o valor EFETIVO (calculado ou
    // editado à mão), `hpAuto` controla o modo. `hp.value` continua sempre editável
    // (PV atual pode ficar abaixo do máximo por dano), só `hp.max` segue o automático.
    hpAuto: true,
    conditions: [],
    // Testes de Resistência contra a Morte (regra oficial: d20 fixo vs CD 10,
    // sem modificador nenhum) -- zera sozinho sempre que `hp.value` sobe
    // acima de 0 (FoundrySheetView.jsx cuida disso no mesmo lugar que já
    // muda `hp.value`, nunca precisa de ação separada do jogador).
    deathSaves: { success: 0, failure: 0 },
    // Contadores livres do jogador (ex: "Flechas", "Ki") -- nome/máximo/atual
    // escolhidos na hora, ver ChargesBox.jsx. `recoverOn: "short"` recupera em
    // QUALQUER descanso (curto ou longo, igual Magia de Pacto); "long" só no longo.
    charges: [],
    // Espaços de magia "normais" gastos, por círculo (1-9) -- máximo é sempre
    // CALCULADO (spellSlotsForCharacter.js), nunca guardado; só o gasto persiste.
    spellSlotsUsed: {},
    // Espaços de Magia de Pacto (Bruxo) gastos -- piscina própria, separada da de cima.
    pactSlotsUsed: 0,
    // Dados de Vida gastos, por ÍNDICE de `classes[]` (cada entrada de classe tem seu
    // próprio dado -- d6/d8/d10/d12 -- então não dá pra somar numa chave só).
    hitDiceSpent: {},
    // Cargas de features de classe/subclasse/raça com `uses` no banco (Segundo
    // Fôlego, Canalizar Divindade, Pontos de Ki...), detectadas automaticamente
    // -- ver schema/featureUses.js. Chave = `item.key` (ex: "class:Guerreiro:
    // Segundo Fôlego:1"), valor = quantidade GASTA (máximo é sempre calculado,
    // nunca guardado, igual spellSlotsUsed). Separado de `charges` (cargas que
    // o jogador cria à mão em ChargesBox.jsx).
    featureUses: {},
    // Moedas CUSTOM (nome livre + quantidade) da seção "Monetária" na aba
    // Detalhes -- ver MoneyBox.jsx. As 5 moedas padrão de D&D (PP/GP/EP/SP/CP)
    // continuam em `currency` (mesmo campo já usado na aba Inventário); isso
    // aqui é só pras adicionais que o jogador criar à mão.
    customCurrency: [],
    personality: { trait: "", ideal: "", bond: "", flaw: "" },
    appearance: { gender: "", age: "", height: "", weight: "", eyes: "", hair: "", skin: "", faith: "", description: "" },
    notes: "",
  };
}
