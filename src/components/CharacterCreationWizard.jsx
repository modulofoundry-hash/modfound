import { useEffect, useMemo, useState } from "react";
import { createEmptyCharacter, deriveDarkvisionFeet, resolveProgressiveSize, featName, featRules } from "../schema/character";
import { RulesModeToggle } from "./RulesModeToggle";
import { StepRaca } from "./wizard/StepRaca";
import { StepAntecedente } from "./wizard/StepAntecedente";
import { ClassesInput } from "./ClassesInput";
import { StepAtributos } from "./wizard/StepAtributos";
import { StepMelhorias, CHIP_DEFS } from "./wizard/StepMelhorias";
import { StepEscolhasDeClasse } from "./wizard/StepEscolhasDeClasse";
import { CLASS_CHOICE_CATEGORY_LABELS } from "../utils/classChoiceLabels";
import { StepMaestriaDeArma } from "./wizard/StepMaestriaDeArma";
import { StepProficienciaDeArma } from "./wizard/StepProficienciaDeArma";
import { StepAnimalEnhancement } from "./wizard/StepAnimalEnhancement";
import { StepMagias } from "./wizard/StepMagias";
import { StepPericias } from "./wizard/StepPericias";
import { StepIdiomas } from "./wizard/StepIdiomas";
import { StepEquipamento } from "./wizard/StepEquipamento";
import { StepIdentidade } from "./wizard/StepIdentidade";
import { FoundrySheetView } from "./FoundrySheetView";
import { FeatsInput } from "./FeatsInput";
import featsData from "../data/content/feats.json";
import optionalFeaturesData from "../data/content/optionalfeatures.json";
import equipmentData from "../data/content/equipment.json";
import spellsData from "../data/content/spells.json";
import { computeArmorClass } from "../utils/computeArmorClass";
import { computeHitPoints } from "../utils/computeHitPoints";
import { useCharacterAppliers } from "../hooks/useCharacterAppliers";
import { useAbilityImprovements } from "../hooks/useAbilityImprovements";
import { computeExpertiseGrants } from "../utils/expertiseGrants";
import { useClassChoices } from "../hooks/useClassChoices";
import { useLessonsOfTheFirstOnes } from "../hooks/useLessonsOfTheFirstOnes";
import { useWeaponMasteryChoices } from "../hooks/useWeaponMasteryChoices";
import { weaponMasterySlots, resolveFixedWeaponProficiency } from "../utils/weaponMastery";
import { useWeaponProficiencyChoices } from "../hooks/useWeaponProficiencyChoices";
import { weaponProficiencySlots } from "../utils/weaponProficiency";
import { useAnimalEnhancementChoices } from "../hooks/useAnimalEnhancementChoices";
import { animalEnhancementSlots, reversedAnimalEnhancementChoices } from "../utils/animalEnhancement";
import { resolveClassMatches } from "../schema/resolveClassMatches";
import {
  computeGrantedSpells,
  computeSubclassSpellChoices,
  computeFeatSpellChoices,
  computeOptionalFeatureSpellChoices,
} from "../schema/grantedSpells";
import { hasActiveSpellcasting, spellProgressionForCharacter, isCantripName } from "../schema/spellProgression";
import racesData from "../data/content/races.json";
import backgroundsData from "../data/content/backgrounds.json";
import classesData from "../data/content/classes.json";
import { isClassRulesCompatible } from "../schema/classEditions";
import subclassesData from "../data/content/subclasses.json";

// Mesma lógica de tamanho de OriginPicker.jsx — array ["S","M"] (2024) ou
// string "M"/"S/M" (2014).
function sizeToLetters(size) {
  if (Array.isArray(size)) return size.filter(Boolean);
  if (typeof size === "string") return size.split("/").filter(Boolean);
  return [];
}

// Mesma ideia de resolveClassMatches (schema/resolveClassMatches.js), mas pra
// Raça/Antecedente: dado o nome + edição já gravados no personagem, acha o
// item correspondente no banco -- usado só no modo de EDIÇÃO, pra popular
// `raceMatch`/`backgroundMatch` no primeiro render (sem isso, etapas
// condicionais como "Feats", que dependem de `raceMatch?.originFeat`, ficam
// escondidas até o usuário reabrir a etapa Raça/Antecedente à toa).
function resolveSimpleMatch(items, name, rules) {
  if (!name) return null;
  return items.find((i) => i.name === name && rules && i.rules === rules) ?? items.find((i) => i.name === name) ?? null;
}

// Quantos talentos o personagem já tem no total, de QUALQUER fonte — raça de
// escolha livre (Human Variant/Custom Lineage) + antecedente 2024 (talento de
// origem, sempre 1, nome já resolvido) + slots de classe (Melhoria de
// Atributo) já trocados por talento (só conta quando o talento em si já foi
// escolhido — `choice === "feat"` sozinho, sem `feat` ainda, é um card no
// meio da escolha, não preenche a lista). Usado só pro contador "X/N" da
// etapa Feats, não pra decidir se ela aparece (ver openFeatChoiceSlots).
function totalFeatSlots(character, raceMatch, backgroundMatch) {
  const raceSlots = raceMatch?.originFeat?.count ?? 0;
  const backgroundSlots = backgroundMatch?.originFeat ? 1 : 0;
  const classSlots = character.abilityImprovements.filter((i) => i.choice === "feat" && i.feat).length;
  return raceSlots + backgroundSlots + classSlots;
}

// Quantos slots de talento ainda estão em ABERTO pra escolher via a busca da
// etapa Feats. No banco atual, só a RAÇA concede ESCOLHA livre de talento
// (Human Variant/Custom Lineage, `originFeat: {count}`) — antecedente 2024
// já vem com o NOME resolvido (não é escolha, é concessão fixa) e o talento
// trocado por ASI de classe é escolhido dentro do próprio card da etapa
// Melhorias (picker embutido lá, não usa a busca daqui). Por isso a etapa
// Feats (e a busca dentro dela) só existe pra essa escolha da raça — pedido
// explícito do usuário: "só aparece se algo conceder a ESCOLHA do talento",
// não simplesmente "algum item concedeu um talento".
function openFeatChoiceSlots(character, raceMatch, backgroundMatch) {
  const raceSlots = raceMatch?.originFeat?.count ?? 0;
  if (!raceSlots) return 0;
  const resolvedElsewhere = [
    backgroundMatch?.originFeat,
    ...character.abilityImprovements.filter((i) => i.choice === "feat" && i.feat).map((i) => i.feat),
  ].filter(Boolean);
  const chosenByRace = Math.max(0, character.feats.length - resolvedElsewhere.length);
  return Math.max(0, raceSlots - chosenByRace);
}

// Além da busca (acima), a etapa Feats também precisa aparecer quando um
// talento JÁ resolvido (ex: "Musician" vindo sozinho do originFeat de um
// Antecedente 2024, sem passar pela busca nenhuma) concede uma escolha
// própria de perícia/ferramenta -- achado ao vivo: Musician concede 3
// instrumentos musicais à escolha, mas a etapa inteira ficava escondida
// (só existia condição pra busca de talento LIVRE da raça), então esse
// picker nunca aparecia pra ninguém, mesmo depois de FeatsInput.jsx passar
// a saber renderizar `toolChoice`/`skillChoice` de talento.
// `abilityBonus` (nov/2026, auditoria de talentos): MESMO bug, achado ao
// vivo escolhendo "Actor" (bônus fixo, +1 Carisma) pelo slot livre da Raça
// (Human Variant) -- o talento que FECHA o último slot livre também é o
// único jeito de a etapa aparecer, então o botão "Aplicar bônus nos
// Atributos" nunca tinha chance de ser clicado (a etapa já tinha sumido no
// mesmo render que adicionou o talento). Mesma falta de rastreio de
// "já aplicado" que skillChoice/toolChoice já tinham antes desta correção
// -- aceitável (mesmo padrão), a etapa só fica "grudada" mesmo depois de
// aplicado, nunca escondendo algo que falta aplicar.
function featsNeedGrantReview(character, featsData) {
  return character.feats.some((entry) => {
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === featName(entry) && f.rules === rules)) ||
      featsData.find((f) => f.name === featName(entry));
    return !!(found?.skillChoice || found?.toolChoice || found?.abilityBonus || found?.mixedProficiencyChoice || found?.resistanceChoice);
  });
}

// Todo slot de Melhoria de Atributo disponível pro personagem: um por
// combinação classe+nível-de-ASI já alcançado (ASI é por nível de CADA
// classe, não nível total do personagem — multiclasse soma slots
// independentes). `classMatches[i].classData.asiLevels` vem do
// generate-site-content.mjs (extraído da feature "Ability Score Improvement").
//
// Epic Boon (2024, nível 19 na maioria das classes) usa o MESMO slot —
// achado real testando o level-up da Pugilist: o texto da feature é "gain an
// Epic Boon feat OR ANOTHER FEAT of your choice for which you qualify", ou
// seja, é um slot de ASI/Talento igual aos outros (o picker de talento já
// não filtra por pré-requisito nenhum, então Epic Boons já aparecem na busca
// sem precisar de UI própria) — só faltava o NÍVEL entrar na lista de slots.
// Nunca hardcoded como "nível 19": lido da própria feature "Epic Boon" de
// cada classe (algumas fontes de terceiros podem usar outro nível).
export function abilityImprovementSlots(character, classMatches) {
  const slots = [];
  character.classes.forEach((row, classIndex) => {
    const classData = classMatches[classIndex]?.classData;
    const asiLevels = classData?.asiLevels ?? [];
    const epicBoonLevel = classData?.features?.find((f) => f.name === "Epic Boon")?.level;
    const levels = epicBoonLevel && !asiLevels.includes(epicBoonLevel) ? [...asiLevels, epicBoonLevel] : asiLevels;
    for (const level of levels) {
      if (level <= (row.level ?? 1)) slots.push({ classIndex, level, className: row.name });
    }
  });
  return slots;
}

// Quantas escolhas de cada categoria (Fighting Style/Metamagic/Invocations/
// Maneuvers/Infusions) a classe (+ subclasse, se der alguma também — ex:
// Battle Master "Maneuvers", Champion "Additional Fighting Style") já libera
// no nível atual. `optionalFeatureChoices[].progression` é CUMULATIVO
// (`{"3":2,"10":3,"17":4}` = "no nível 10 você TEM 3", não "+3") — por isso
// pega só o maior nível já alcançado, não soma todos os degraus. Duas fontes
// da MESMA categoria (classe + subclasse) somam entre si (Fighter base + Champion
// são pools independentes que se somam num total maior).
// `rules` de cada pool vem de quem CONCEDEU ela (classe ou subclasse), nunca
// do `rulesMode` do personagem -- bug real achado ao vivo: personagem 2024
// com subclasse só-2014 (ex: College of Swords, XGE) zerava o pool de Estilo
// de Luta inteiro (0 resultados), porque o filtro usava a edição do
// PERSONAGEM em vez da edição de quem concede a escolha. Misturar edição
// (personagem 2024 + subclasse 2014) é suportado de propósito neste projeto
// (ver [[feature_rulesmode_2014_2024]]: "classe filtro duro, resto tag+livre"),
// então precisa resolver por fonte, não por characterRules.
// `itemChoiceGrants` é o mecanismo do Artificer 2024 (EFA) "Replicate Magic
// Item"/"Plans Known" -- diferente de `optionalFeatureChoices`, não tem
// `category` própria (só existe essa mecânica numa classe hoje) nem
// `progression` cumulativo: é uma lista de tiers `{level, count, items}`, cada
// um com um `count` de quantas escolhas NOVAS aquele degrau libera (não um
// total acumulado -- ao contrário do `progression` acima) e uma lista de
// nomes já cumulativa (o tier de nível 6 já inclui os itens do tier de nível
// 2). Por isso: soma o `count` de todo tier alcançado, mas usa só o POOL do
// tier de maior nível alcançado (ele já contém os nomes dos tiers menores).
// Categoria sintética `${identifier}ItemChoice` -- não existe no JSON, mas
// isola a mecânica por classe sem precisar inventar um nome fixo tipo
// "artificerReplicateMagicItem" que quebraria se outra classe ganhasse a
// mesma mecânica um dia.
function accumulateItemChoices(counts, source, level) {
  for (const tier of source?.itemChoiceGrants ?? []) {
    if (tier.level > level) continue;
    const category = `${source.identifier ?? source.name}ItemChoice`;
    const prev = counts.get(category) ?? {
      count: 0,
      source: "itemChoice",
      rules: source.rules,
      pool: [],
      label: "Plano de Item Mágico (Replicate Magic Item)",
      _maxTierLevel: -1,
    };
    prev.count += tier.count ?? 0;
    if (tier.level >= prev._maxTierLevel) {
      prev._maxTierLevel = tier.level;
      prev.pool = tier.items ?? [];
      if (tier.label) prev.label = tier.label;
    }
    counts.set(category, prev);
  }
}

function categoryCountsForClass(classData, subclassData, level) {
  const counts = new Map();
  function accumulate(source) {
    for (const pool of source?.optionalFeatureChoices ?? []) {
      const reached = Object.keys(pool.progression ?? {})
        .map(Number)
        .filter((lvl) => lvl <= level);
      if (!reached.length) continue;
      const count = pool.progression[Math.max(...reached)];
      if (!count) continue;
      const prev = counts.get(pool.category) ?? { count: 0, source: pool.source ?? "optionalFeature", rules: source.rules };
      prev.count += count;
      counts.set(pool.category, prev);
    }
    accumulateItemChoices(counts, source, level);
  }
  accumulate(classData);
  accumulate(subclassData);
  return counts;
}

// Mesmo mecanismo de `categoryCountsForClass`, mas pra TALENTO/ANTECEDENTE
// (Rune Shaper BGG / House Agent ERLW) -- os dois têm pool que cresce/existe
// sem depender de nível de CLASSE nenhum (talento: metade do bônus de
// proficiência, só muda de valor 2 vezes no jogo; antecedente: escolha única
// desde o nível 1, nunca escala) -- por isso os dois usam nível TOTAL do
// personagem em vez do nível de uma linha de classe específica. `sourceName`
// vem de `character.feats` (array) OU `character.background` (nome único).
function categoryCountsForFeats(character, featsData, backgroundsData) {
  const level = (character.classes ?? []).filter((c) => c.name).reduce((sum, c) => sum + (Number(c.level) || 0), 0);
  const counts = new Map();
  // `rules: character.backgroundRules` -- sem isso, um nome de antecedente que
  // existe nas DUAS edições com dado DIFERENTE (achado real: "House Agent" é
  // ERLW 2014 -- escolhe 1 casa dragonmarked, ganha o par -- E TAMBÉM EFA 2024
  // -- mecânica totalmente diferente, "escolha 1 ferramenta de artesão"
  // qualquer) resolve pro primeiro que `.find()` achar, edição errada incluída.
  // MESMO cuidado agora pra `character.feats` (nov/2026): cada entrada já
  // guarda sua própria `rules` (ver schema/character.js), usada aqui do
  // mesmo jeito.
  const sources = [
    ...(character.feats ?? []).map(
      (entry) =>
        (featRules(entry) && featsData.find((f) => f.name === featName(entry) && f.rules === featRules(entry))) ||
        featsData.find((f) => f.name === featName(entry)),
    ),
    backgroundsData.find((b) => b.name === character.background && b.rules === character.backgroundRules),
  ].filter(Boolean);
  for (const source of sources) {
    for (const pool of source.optionalFeatureChoices ?? []) {
      const reached = Object.keys(pool.progression ?? {})
        .map(Number)
        .filter((lvl) => lvl <= level);
      if (!reached.length) continue;
      const count = pool.progression[Math.max(...reached)];
      if (!count) continue;
      const prev = counts.get(pool.category) ?? { count: 0, source: pool.source ?? "optionalFeature", sourceName: source.name, rules: source.rules };
      prev.count += count;
      counts.set(pool.category, prev);
    }
  }
  return counts;
}

// Um "slot" aqui é um CARD inteiro (classe+categoria), não uma escolha
// individual -- cada card carrega `count` picks (ver StepEscolhasDeClasse).
// `featsData`/`backgroundsData` são opcionais (chamadas antigas continuam
// funcionando sem talento/antecedente nenhum com pool de escolha) -- hoje
// Rune Shaper (talento) e House Agent (antecedente) usam isso.
export function classChoiceSlots(character, classMatches, featsData = [], backgroundsData = []) {
  const slots = [];
  character.classes.forEach((row, classIndex) => {
    const counts = categoryCountsForClass(classMatches[classIndex]?.classData, classMatches[classIndex]?.subclassData, row.level ?? 1);
    for (const [category, info] of counts) {
      slots.push({ classIndex, className: row.name, category, count: info.count, source: info.source, rules: info.rules, pool: info.pool, label: info.label });
    }
  });
  const featCounts = categoryCountsForFeats(character, featsData, backgroundsData);
  for (const [category, info] of featCounts) {
    slots.push({ classIndex: "feat", className: info.sourceName, category, count: info.count, source: info.source, rules: info.rules });
  }
  return slots;
}

// Porta 1:1 do app (CharacterCreationWizard.js) -- faltava aqui no site: um
// Fighter nível 3 (ou qualquer classe que já libera subclasse) concluía sem
// nenhuma subclasse escolhida.
export function missingSubclassSlots(character, classMatches) {
  return character.classes
    .map((row, index) => ({ row, index }))
    .filter(({ row, index }) => row.name && !row.subclass && (row.level ?? 1) >= (classMatches[index]?.classData?.subclassLevel ?? Infinity));
}

// As funções `*Slots` acima devolvem TODO slot elegível (não só o que falta
// escolher) -- servem tanto pra desenhar a etapa (que mostra escolhas já
// feitas pra revisão/edição, ver StepMelhorias/StepEscolhasDeClasse/etc)
// quanto pro `conditional` de STEP_DEFS (decide SE a etapa existe, não se já
// terminou). Pra bloquear "Concluir" precisa de uma segunda rodada,
// cruzando contra o que já foi escolhido de verdade -- mesmo padrão de
// `missingSubclassSlots` acima.
function missingAbilityImprovementSlots(character, classMatches) {
  return abilityImprovementSlots(character, classMatches).filter((slot) => {
    const improvement = character.abilityImprovements.find((i) => i.classIndex === slot.classIndex && i.level === slot.level);
    if (!improvement?.choice) return true;
    if (improvement.choice === "feat") return !improvement.feat;
    const chips = CHIP_DEFS[improvement.choice] ?? [];
    return !chips.every((c) => improvement.assignments?.[c.id]);
  });
}

// Um "slot" de classChoiceSlots é um CARD (classe+categoria) com `count`
// picks -- duas classes diferentes (multiclasse) podem conceder a MESMA
// categoria, então o que importa pra completude é o TOTAL por categoria
// (soma de todos os cards), comparado contra quantos `classChoices` já
// existem daquela categoria -- não cada card isolado.
function missingClassChoiceSlots(character, classMatches, featsData, backgroundsData) {
  const slots = classChoiceSlots(character, classMatches, featsData, backgroundsData);
  const requiredByCategory = new Map();
  for (const slot of slots) {
    requiredByCategory.set(slot.category, (requiredByCategory.get(slot.category) ?? 0) + slot.count);
  }
  const missing = [];
  for (const [category, required] of requiredByCategory) {
    const chosen = (character.classChoices ?? []).filter((c) => c.category === category).length;
    if (chosen < required) missing.push({ category, required, chosen, label: CLASS_CHOICE_CATEGORY_LABELS[category] ?? category });
  }
  return missing;
}

function missingWeaponProficiencySlots(character, raceData, featsData) {
  return weaponProficiencySlots(character, raceData, featsData).filter(
    (slot) => (character.weaponProficiencies ?? []).filter((c) => c.sourceKey === slot.sourceKey).length < slot.count,
  );
}

function missingWeaponMasterySlots(character, classMatches, featsData) {
  return weaponMasterySlots(character, classMatches, featsData).filter(
    (slot) => (character.weaponMasteryChoices ?? []).filter((c) => c.sourceKey === slot.sourceKey).length < slot.count,
  );
}

function missingAnimalEnhancementSlots(character) {
  return animalEnhancementSlots(character).filter(
    (slot) => !(character.animalEnhancementChoices ?? []).some((c) => c.slotKey === slot.slotKey),
  );
}

// Só os tetos numéricos bem-definidos (truque/conhecida/preparada vs
// `spellProgressionForCharacter`, mesma conta exibida em StepMagias.jsx).
// Os pickers de escolha (subclasse/talento/escolha de classe) são cobertos
// à parte por `missingSpellChoiceSlots`, abaixo.
function missingSpellCaps(character, classMatches) {
  if (!hasActiveSpellcasting(character, classMatches)) return false;
  const caps = spellProgressionForCharacter(character, classMatches);
  const classSpells = character.spells.filter((s) => !s.bonus);
  const cantripCount = classSpells.filter((s) => isCantripName(s.name, spellsData)).length;
  const knownCount = classSpells.length - cantripCount;
  const preparedCount = classSpells.filter((s) => s.prepared && !isCantripName(s.name, spellsData)).length;
  const combinedActiveCap = (caps.spellsKnown ?? 0) + (caps.maxPrepared ?? 0);
  if (caps.hasWizard) {
    return cantripCount < caps.cantripsKnown || knownCount < (caps.spellbookSize ?? 0) || preparedCount < (caps.maxPrepared ?? 0);
  }
  return cantripCount < caps.cantripsKnown || knownCount < combinedActiveCap;
}

// Cobre o gap dos pickers de escolha (subclasse/talento/escolha de classe,
// ver StepMagias.jsx `subclassSpellChoices`/`featSpellChoices`/
// `classChoiceSpellChoices`) -- `character.spells` não marca DE QUAL escolha
// cada magia bônus veio, então conta por pertencer ao POOL da escolha
// (`s.bonus && choice.pool.includes(s.name)`), mesmo critério que a própria
// UI já usa pra mostrar "X/N escolhidas" em cada card (`chosenForScoped` em
// StepMagias.jsx). Risco aceito: pools de cards diferentes da MESMA fonte
// podem se sobrepor (ex: nível 3 x nível 5 de uma subclasse), podendo
// contar a mesma magia pros dois -- mesma tolerância que a UI já tem, não é
// pior que o que já existia.
function missingSpellChoiceSlots(character, classMatches, featsData, optionalFeaturesData) {
  const choices = [
    ...computeSubclassSpellChoices(character, classMatches),
    ...computeFeatSpellChoices(character, featsData),
    ...computeOptionalFeatureSpellChoices(character, optionalFeaturesData),
  ];
  return choices.filter(
    (choice) => (character.spells ?? []).filter((s) => s.bonus && choice.pool.includes(s.name)).length < choice.count,
  );
}

// Mesma limitação aceita acima pra Magias, aplicada a Idiomas:
// `character.languages` é um array achatado sem distinguir idioma FIXO
// (Raça/Antecedente/padrão 2024 "Common") de escolha LIVRE (`languageChoice`,
// ChoicePicker em StepIdiomas.jsx) -- sem tag de origem, não dá pra saber com
// certeza QUAL escolha falta. Em vez disso, compara o TOTAL esperado (fixo
// deduplicado + N de escolha livre de cada fonte) contra o total que já
// existe. Risco aceito: se o jogador escolher de propósito um idioma que já
// é fixo (raro, o picker não impede), o total fica menor que o esperado por
// dedup mesmo a escolha tendo sido "feita" -- mesmo espírito de tolerância
// do bloco de Magias acima.
function missingLanguageSlots(character, raceMatch, backgroundMatch, rulesMode) {
  const fixed = new Set();
  for (const matched of [raceMatch, backgroundMatch]) {
    for (const lang of (matched?.languages ?? "").split(",").map((l) => l.trim()).filter(Boolean)) fixed.add(lang);
  }
  if (rulesMode === "2024") fixed.add("Common");
  const choiceCount =
    (raceMatch?.languageChoice?.count ?? 0) + (backgroundMatch?.languageChoice?.count ?? 0) + (rulesMode === "2024" ? 2 : 0);
  return Math.max(0, fixed.size + choiceCount - (character.languages?.length ?? 0));
}

// Definição de cada etapa: `title`/`blurb` são o texto explicativo mostrado no
// topo da etapa (pedido do usuário: toda etapa avisa o que ela é).
// `conditional` (opcional) esconde a etapa quando a função retornar falso —
// hoje só "Magias" usa isso (só aparece se alguma classe escolhida é
// conjuradora).
const STEP_DEFS = [
  {
    key: "regras",
    label: "Regras",
    title: "Edição das regras",
    blurb:
      "Escolha se este personagem segue o Player's Handbook de 2014 (clássico) ou o de 2024 (revisado). " +
      "Isso decide se o bônus de atributo vem da Raça (2014) ou do Antecedente (2024), e filtra as opções de Classe.",
  },
  {
    key: "nivel",
    label: "Nível",
    title: "Nível do personagem",
    blurb:
      "Em que nível esse personagem começa? Não precisa ser nível 1 — dá pra criar já num nível mais alto. " +
      "Isso decide se a etapa de Classe já libera a escolha de subclasse (algumas classes só escolhem subclasse a partir de um nível maior que 1).",
  },
  {
    key: "atributos",
    label: "Atributos",
    title: "Atributos",
    blurb: "Escolha como gerar os 6 atributos do personagem: Array Padrão, Compra por Pontos ou Rolagem — cada método tem um botão de informação explicando como funciona.",
  },
  {
    key: "raca",
    label: "Raça",
    title: "Raça / Espécie",
    blurb: "Escolha a raça (ou espécie, no termo do 2024) do personagem. Isso pode conceder perícias, ferramentas, idiomas, tamanho, sentidos e equipamento.",
  },
  {
    key: "antecedente",
    label: "Antecedente",
    title: "Antecedente",
    blurb: "O antecedente representa a vida do personagem antes de virar aventureiro. Concede perícias, ferramentas, idiomas e equipamento — e no 2024, também o bônus de atributo e um talento de origem.",
  },
  {
    key: "classes",
    label: "Classe",
    title: "Classe(s)",
    blurb: "Escolha a classe principal do personagem (e, se for multiclasse, as demais). A subclasse só aparece disponível se o nível já alcançou o mínimo dela.",
  },
  {
    key: "melhorias",
    label: "Melhorias",
    title: "Melhoria de Atributo",
    blurb:
      "Em certos níveis, cada classe libera a escolha entre aumentar atributos (+2 em um, ou +1 em dois) ou pegar um talento. " +
      "Arraste o bônus pro atributo de destino, ou escolha um talento numa lista.",
    conditional: ({ character, classMatches }) => abilityImprovementSlots(character, classMatches).length > 0,
  },
  {
    key: "escolhas",
    label: "Escolhas",
    title: "Escolhas de Classe",
    blurb:
      "Algumas classes concedem um pool de opções que cresce com o nível — Estilo de Luta, Metamagia, Invocações Místicas, " +
      "Manobras (Battle Master) ou Infusões (Artífice). Escolha aqui cada uma; conforme o personagem sobe de nível, novos slots aparecem.",
    conditional: ({ character, classMatches }) => classChoiceSlots(character, classMatches, featsData, backgroundsData).length > 0,
  },
  {
    key: "proficiencia",
    label: "Proficiência",
    title: "Proficiência com Arma",
    blurb:
      "Weapon Master (PHB 2014) e Hobgoblin (VGM) concedem proficiência com um número de armas simples/marciais À ESCOLHA — " +
      "diferente de Weapon Mastery (2024, etapa seguinte), aqui é a proficiência em si, não uma propriedade extra numa arma já proficiente.",
    conditional: ({ character }) => weaponProficiencySlots(character, racesData, featsData).length > 0,
  },
  {
    key: "maestria",
    label: "Maestria",
    title: "Weapon Mastery (2024)",
    blurb:
      "Fighter, Barbarian, Paladin, Ranger e Rogue (2024) concedem acesso à propriedade de maestria de N armas entre as que o " +
      "personagem já é proficiente — o talento Weapon Master soma mais 1. Escolha aqui quais armas.",
    conditional: ({ character, classMatches }) => weaponMasterySlots(character, classMatches, featsData).length > 0,
  },
  {
    key: "animalEnhancement",
    label: "Animal Enhancement",
    title: "Animal Enhancement (Simic Hybrid)",
    blurb:
      "Simic Hybrid (GGR) escolhe 1 traço animal no nível 1 e outro no nível 5 — a opção do nível 1 sai do pool do nível 5, " +
      "não dá pra repetir a mesma escolha duas vezes.",
    conditional: ({ character }) => animalEnhancementSlots(character).length > 0 || reversedAnimalEnhancementChoices(character).length > 0,
  },
  {
    key: "pericias",
    label: "Perícias",
    title: "Perícias, Ferramentas e Equipamento",
    blurb:
      "Escolha aqui tudo que Raça/Antecedente/Classe concederam — perícia, ferramenta e equipamento, discriminando de onde vem cada concessão e quantas dá pra escolher.",
  },
  {
    key: "idiomas",
    label: "Idiomas",
    title: "Idiomas",
    blurb:
      "Idiomas concedidos por Raça/Antecedente — fixos ou de escolha livre (discriminando quantos dá pra escolher) — " +
      "mais qualquer outro idioma que o personagem conheça.",
  },
  {
    key: "equipamento",
    label: "Equipamento",
    title: "Equipamento e Dinheiro",
    blurb:
      "Dinheiro (moedas) e qualquer item adicional do personagem. O equipamento de escolha concedido pela Raça/Antecedente/Classe já foi resolvido na etapa de Perícias — o que aparece aqui é só o resultado, mais espaço pra adicionar itens à mão.",
  },
  {
    key: "feats",
    label: "Feats",
    title: "Feats",
    blurb:
      "Só aparece quando a Raça concede uma escolha LIVRE de talento (ex: Human Variant). " +
      "Talento de origem do Antecedente e talento trocado por bônus de atributo na etapa Melhorias já vêm resolvidos sozinhos, sem precisar dessa busca.",
    conditional: ({ character, raceMatch, backgroundMatch }) =>
      openFeatChoiceSlots(character, raceMatch, backgroundMatch) > 0 || featsNeedGrantReview(character, featsData),
  },
  {
    key: "magias",
    label: "Magias",
    title: "Magias",
    blurb: "Magias que o personagem conhece ou tem preparadas.",
    // Aparece se tiver classe conjuradora OU se Raça/Feat/Subclasse/Escolha de
    // Classe já concede alguma magia sozinha (ex: Erina Spiritfarer) -- sem
    // isso o personagem nunca via o aviso de "Concedidas automaticamente"
    // quando não tinha nenhuma classe conjuradora escolhida. Terceira condição
    // (`computeSubclassSpellChoices`) cobre escolha FIXA de magia de subclasse
    // sem `spellcasting` real (ex: Black Magic do Pugilist/Hand of Dread).
    // Quarta condição (`computeFeatSpellChoices`) cobre talento com pool de
    // escolha (Magic Initiate etc.) vindo de qualquer fonte fixa (Antecedente,
    // Melhoria de Atributo) -- sem `spellcasting` real também.
    conditional: ({ character, classMatches, raceMatch }) =>
      hasActiveSpellcasting(character, classMatches) ||
      computeGrantedSpells({ character, raceMatch, classMatches, featsData, optionalFeaturesData }).length > 0 ||
      computeSubclassSpellChoices(character, classMatches).length > 0 ||
      computeFeatSpellChoices(character, featsData).length > 0,
  },
  {
    key: "identidade",
    label: "Identidade",
    title: "Identidade e Aparência",
    blurb: "Nome, retrato, alinhamento, personalidade e aparência do personagem.",
  },
  {
    key: "confirmacao",
    label: "Confirmação",
    title: "Confirmação",
    blurb: "Revise tudo antes de salvar o personagem.",
  },
];

function StepPlaceholder({ stepKey }) {
  return <p className="wizard-placeholder">Etapa "{stepKey}" ainda em construção.</p>;
}

function StepRegras({ rulesMode, onChange }) {
  return (
    <div className="wizard-step-regras">
      <RulesModeToggle value={rulesMode} onChange={onChange} />
    </div>
  );
}

function StepNivel({ targetLevel, onChange }) {
  return (
    <label className="wizard-nivel-field">
      Nível inicial
      <input
        type="number"
        min="1"
        max="20"
        value={targetLevel}
        onChange={(event) => onChange(Math.min(20, Math.max(1, Number(event.target.value) || 1)))}
      />
    </label>
  );
}

// Linhas do resumo — usadas tanto no painel lateral fixo (visível em toda
// etapa) quanto numa versão maior na etapa final de Confirmação, sem
// duplicar a lógica.
function summaryRows(character, targetLevel, ac, hp) {
  const classSummary = (character.classes ?? [])
    .filter((c) => c.name)
    .map((c) => `${c.name}${c.subclass ? ` (${c.subclass})` : ""} ${c.level}`)
    .join(" / ");
  const hasClass = character.classes?.some((c) => c.name);

  return [
    ["Regras", character.rulesMode ? (character.rulesMode === "2014" ? "2014" : "2024") : null],
    // Nível fica "—" (igual a Classe acima) enquanto nenhuma classe foi
    // escolhida -- sem isso mostrava "Nível: 1" fantasma desde o início do
    // wizard, antes de qualquer classe existir.
    ["Nível", hasClass ? targetLevel : null],
    ["Raça", character.race || null],
    ["Antecedente", character.background || null],
    ["Classe", classSummary || null],
    ["CA", character.race || hasClass || character.equipment?.length ? ac : null],
    ["PV", hasClass ? hp : null],
    [
      "Atributos",
      Object.values(character.abilities ?? {}).some((v) => v !== 10)
        ? Object.entries(character.abilities)
            .map(([k, v]) => `${k.toUpperCase()} ${v}`)
            .join(" ")
        : null,
    ],
    ["Perícias", character.skillProficiencies?.length ? character.skillProficiencies.join(", ") : null],
    ["Idiomas", character.languages?.length ? character.languages.join(", ") : null],
    ["Equipamento", character.equipment?.length ? `${character.equipment.length} item(ns)` : null],
    ["Feats", character.feats?.length ? character.feats.map(featName).join(", ") : null],
    ["Escolhas de Classe", character.classChoices?.length ? character.classChoices.map((c) => c.name).join(", ") : null],
    ["Magias", character.spells?.length ? `${character.spells.length} magia(s)` : null],
    ["Nome", character.name || null],
    ["Alinhamento", character.alignment || null],
  ];
}

// Resumo ao vivo mostrado na lateral em toda etapa (pedido do usuário: as
// escolhas já feitas devem ficar visíveis o tempo todo, não só na
// confirmação final).
function WizardSummary({ character, targetLevel }) {
  // Mesmo padrão de memoização de FoundrySheetView.jsx (`computedAc`): chaveado
  // só nos campos que `computeArmorClass` de fato lê, não em `character`
  // inteiro -- digitar em Nome/Biografia/Notas não deve reprocessar a busca
  // em equipment.json a cada tecla. Respeita `acAuto:false` (edição manual
  // feita na etapa de Confirmação) do mesmo jeito que a ficha final já faz,
  // pra não mostrar dois números diferentes de CA ao mesmo tempo no wizard.
  const computedAc = useMemo(
    () => computeArmorClass(character, { equipmentData }),
    [character.abilities, character.equipment, character.classes, character.race, character.classChoices, character.animalEnhancementChoices],
  );
  const ac = (character.acAuto ?? true) ? computedAc : character.ac;
  // Mesma ideia pro PV -- `computeHitPoints` só lê classes/hpRolls/abilities.con/
  // feats/race, não `character` inteiro.
  const computedHp = useMemo(
    () => computeHitPoints(character, { classesData }),
    [character.classes, character.abilities?.con, character.feats, character.race, character.raceRules],
  );
  const hp = (character.hpAuto ?? true) ? computedHp : character.hp?.max;
  const rows = summaryRows(character, targetLevel, ac, hp);
  return (
    <aside className="wizard-summary">
      <h3>Resumo</h3>
      <dl className="wizard-summary-list">
        {rows.map(([label, value]) => (
          <div key={label} className={`wizard-summary-row${value ? "" : " wizard-summary-row-empty"}`}>
            <dt>{label}</dt>
            <dd>{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

// Etapa de Confirmação — visual estilo ficha do Foundry (cabeçalho escuro,
// retrato, atributos em destaque), combinado com o usuário como fase seguinte
// do wizard.
function StepConfirmacao({ character, targetLevel }) {
  return <FoundrySheetView character={character} />;
}

// `initialValue` só chega preenchido no modo de EDIÇÃO (editar um personagem
// já existente) — criação de personagem novo nunca passa essa prop. Nesse
// modo o wizard vira um menu de abas de livre navegação (sem Voltar/Pular/
// Próximo sequencial, ver render mais abaixo) e precisa ter `raceMatch`/
// `backgroundMatch`/`classesMatches` resolvidos já no PRIMEIRO render — do
// contrário etapas condicionais (Feats, Melhorias, Escolhas, Magias) ficam
// escondidas até o usuário visitar Raça/Antecedente/Classe à toa, mesmo já
// tendo dado tudo que precisavam pra aparecer.
export function CharacterCreationWizard({ initialValue, onSubmit, onCancel }) {
  const editMode = Boolean(initialValue);

  // Raça/Antecedente mostram as duas edições juntas (com tag) — só Classe é
  // filtrada de verdade pelo modo.
  const allRaces = racesData;
  const allBackgrounds = backgroundsData;

  // Mescla com os padrões em vez de usar `initialValue` cru — uma ficha salva
  // ANTES de um campo novo existir no schema (ex: `senses`, `isOriginal`) não
  // tem essa chave no Firestore, e acessar `character.senses.algo` direto
  // quebra a tela inteira ao abrir pra editar (mesma proteção que
  // CharacterForm.jsx já usava).
  const [character, setCharacter] = useState(() => ({ ...createEmptyCharacter(), ...initialValue }));
  const [targetLevel, setTargetLevel] = useState(() => initialValue?.classes?.[0]?.level ?? 1);
  const [raceMatch, setRaceMatch] = useState(() =>
    initialValue ? resolveSimpleMatch(allRaces, initialValue.race, initialValue.raceRules) : null,
  );
  const [backgroundMatch, setBackgroundMatch] = useState(() =>
    initialValue ? resolveSimpleMatch(allBackgrounds, initialValue.background, initialValue.backgroundRules) : null,
  );
  // Guardado aqui (no wizard, que nunca desmonta durante a navegação entre
  // etapas) em vez de dentro do `ClassesInput` — achado revisando o projeto:
  // `useState` local no `ClassesInput` resetava sozinho toda vez que o
  // wizard saía da etapa Classe e voltava (React desmonta o componente ao
  // trocar de etapa), corrompendo silenciosamente `classMatches` na próxima
  // escolha/remoção. `classMatches` (array) é só a forma derivada que o
  // resto do wizard já espera (StepPericias, abilityImprovementSlots).
  const [classesMatches, setClassesMatches] = useState(() =>
    initialValue ? resolveClassMatches(initialValue.classes, initialValue.rulesMode) : {},
  );
  // `useMemo`, não recomputado cru a cada render: `Object.values` sempre devolve um
  // array NOVO, então sem isso `classMatches` mudava de referência em todo render
  // mesmo sem `classesMatches` ter mudado -- e como `classMatches` entra nas
  // dependências do `useMemo` de `visibleSteps` (abaixo), isso by itself já
  // invalidava aquele memo em toda tecla digitada, mesmo depois de restringir as
  // outras dependências aos campos certos.
  const classMatches = useMemo(() => Object.values(classesMatches), [classesMatches]);
  // Versão de `raceMatch` com `skillChoice` CONDICIONAL ao Variable Trait
  // (Custom Lineage, TCE) -- raça com `variableTrait` no banco guarda
  // `skillChoice: null` (não é mais incondicional, ver tce.json), e cada
  // opção carrega o `skillChoice` equivalente só na opção "skill". Em vez de
  // ensinar StepPericias/GrantSummary sobre Variable Trait, injeta aqui o
  // `skillChoice` da opção ESCOLHIDA (ou nada, se não escolheu/escolheu
  // "darkvision") -- StepPericias continua lendo `raceMatch.skillChoice`
  // normal, sem saber que essa raça é diferente. Raça sem `variableTrait`
  // passa direto (mesma referência, sem custo extra).
  const effectiveRaceMatch = useMemo(() => {
    if (!raceMatch?.variableTrait) return raceMatch;
    const chosen = raceMatch.variableTrait.options.find((o) => o.key === character.raceVariableTraitChoice);
    return { ...raceMatch, skillChoice: chosen?.skillChoice ?? null };
  }, [raceMatch, character.raceVariableTraitChoice]);
  // Mesmo motivo do `classesMatches` acima: guardado aqui (nunca desmonta) em
  // vez de `useState` dentro do `StepAtributos` -- achado ao vivo (usuário
  // reportou): rolar os 6 dados do método "Rolagem", trocar de etapa (ex:
  // Raça) e voltar pra Atributos resetava tudo (dados rolados, distribuição
  // nos atributos e até o método escolhido, sempre voltando pra "Manual") por
  // ser `useState` local -- React desmonta o componente da etapa antiga ao
  // trocar. Os NÚMEROS finais de `character.abilities` já sobreviviam (isso é
  // lifted state de verdade), mas a UI de "quais dados vieram, o que já foi
  // arrastado pra onde" sumia.
  const [abilityRollState, setAbilityRollState] = useState(() => ({
    method: "manual",
    rolledValues: [null, null, null, null, null, null],
    slotFor: {},
  }));
  const [stepKey, setStepKey] = useState(STEP_DEFS[0].key);
  // Achado ao vivo (sync real quebrando): o wizard deixava "Concluir" sem
  // nome nenhum -- Firestore aceita `name: ""` de boa, mas `Actor.create` do
  // Foundry rejeita (falha silenciosa, vira "1 falhou" sem detalhe nenhum pro
  // usuário do lado de lá). Só mostra o aviso DEPOIS de uma tentativa real de
  // concluir sem nome (não aparece logo de cara, incomodaria à toa em toda
  // etapa final) -- some sozinho assim que o campo Nome deixa de ficar vazio.
  const [nameRequiredError, setNameRequiredError] = useState(false);
  // Mesmo fix do app (CharacterCreationWizard.js) -- faltava aqui no site:
  // concluía com `classes: [{name: ""}]`, nenhuma classe escolhida de verdade.
  const [classRequiredError, setClassRequiredError] = useState(false);
  const [raceRequiredError, setRaceRequiredError] = useState(false);
  const [backgroundRequiredError, setBackgroundRequiredError] = useState(false);
  // Faltava no site (existia só no app): subclasse já disponível no nível
  // atual, mas ainda não escolhida.
  const [subclassRequiredError, setSubclassRequiredError] = useState(false);
  // Lote 3/4 -- mesmo padrão acima, 1 estado por etapa condicional que tem
  // conceito real de "slot ainda vazio" (ver missing*Slots acima).
  const [abilityImprovementRequiredError, setAbilityImprovementRequiredError] = useState(false);
  const [classChoiceRequiredError, setClassChoiceRequiredError] = useState(false);
  const [weaponProficiencyRequiredError, setWeaponProficiencyRequiredError] = useState(false);
  const [weaponMasteryRequiredError, setWeaponMasteryRequiredError] = useState(false);
  const [animalEnhancementRequiredError, setAnimalEnhancementRequiredError] = useState(false);
  const [languageRequiredError, setLanguageRequiredError] = useState(false);
  const [featRequiredError, setFeatRequiredError] = useState(false);
  const [spellRequiredError, setSpellRequiredError] = useState(false);
  const [spellBrowserOpen, setSpellBrowserOpen] = useState(false);

  // Classe é a única coisa filtrada de verdade por edição -- mas só quando
  // existem as DUAS versões de verdade (ver classEditions.js), senão uma
  // classe homebrew de edição única (ex: Samurai X) sumiria pra quem
  // escolheu a edição que ela não está marcada com.
  const allClasses = character.rulesMode
    ? classesData.filter((c) => isClassRulesCompatible(c, character.rulesMode))
    : classesData;

  const appliers = useCharacterAppliers(setCharacter);
  const {
    findImprovement,
    revertImprovement,
    pruneImprovementsAbove,
    setImprovementChoice,
    moveImprovementChip,
    unassignImprovementChip,
    pickImprovementFeat,
  } = useAbilityImprovements(character, setCharacter, appliers);
  const { setClassChoice, clearClassChoice } = useClassChoices(setCharacter);
  const { pickFeat: pickLessonsFeat, clearFeat: clearLessonsFeat, removeOccurrence: removeLessonsOccurrence } =
    useLessonsOfTheFirstOnes(setCharacter);
  const { setWeaponMasteryChoice, clearWeaponMasteryChoice } = useWeaponMasteryChoices(setCharacter);
  const { setWeaponProficiencyChoice, clearWeaponProficiencyChoice } = useWeaponProficiencyChoices(setCharacter);
  const { setAnimalEnhancementChoice, clearAnimalEnhancementChoice } = useAnimalEnhancementChoices(setCharacter);

  function pickRace(item) {
    // Reverte o bônus de atributo da raça ANTERIOR antes de trocar -- sem
    // isso, o bônus de uma raça que o jogador já não tem mais ficava pra
    // sempre em `character.abilities` (ver revertAbilityBonusFor).
    appliers.revertAbilityBonusFor("race");
    // Idioma FIXO da raça ANTERIOR também não deve sobreviver a uma troca --
    // mesmo problema que pickBackground já resolve pro talento de origem
    // (abaixo), nunca replicado aqui pra idioma de raça. Bug real achado na
    // revisão: trocar de Dwarf pra Elf deixava "Dwarvish" pra sempre em
    // `character.languages`, mesmo o personagem não sendo mais Anão.
    if (raceMatch?.languages) {
      const oldLanguages = raceMatch.languages.split(",").map((part) => part.trim()).filter(Boolean);
      setCharacter((prev) => ({ ...prev, languages: prev.languages.filter((lang) => !oldLanguages.includes(lang)) }));
    }
    set("race", item.name);
    setRaceMatch(item);
    set("raceRules", item?.rules ?? "");
    const options = sizeToLetters(item?.size);
    appliers.applySize(options.length === 1 ? options[0] : "");
    appliers.applySenses({ darkvision: deriveDarkvisionFeet(item?.traits) });
    // Escolha do Variable Trait (Custom Lineage, TCE) é LIGADA à raça
    // ANTERIOR, igual bônus de atributo/idioma acima -- trocar de raça
    // sempre limpa, mesmo que a raça NOVA também tenha `variableTrait` (força
    // o jogador a escolher de novo, não dá pra inferir se a escolha antiga
    // ainda faz sentido pra uma fonte diferente). Não precisa reverter
    // `senses.darkvision` à parte -- `applySenses` acima já sobrescreve com o
    // valor derivado da raça NOVA.
    set("raceVariableTraitChoice", "");
    // Bônus de teste ligado à escolha de skillChoice/toolChoice da RAÇA
    // (Vedalken "Tireless Precision", ver raceSkillCheckBonus/
    // raceToolCheckBonus no schema) -- mesmo espírito do reset acima, trocar
    // de raça sempre limpa (mesmo se a raça NOVA também tiver
    // `checkBonusOnChoice`, força escolher de novo via GrantSummary).
    set("raceSkillCheckBonus", null);
    set("raceToolCheckBonus", null);
    // Mesmo espírito dos 2 resets acima -- resistência ESCOLHIDA (Dragonborn
    // etc.) não deve sobreviver à troca de raça (ver resolveCharacterResistances).
    set("raceResistancePicks", []);
    // Idioma FIXO da raça (ex: "comum, anão") entra sozinho, mesmo espírito de
    // applySize/applySenses logo acima -- não é uma escolha do jogador, é
    // concessão garantida, então não faz sentido depender de um clique em
    // "Adicionar" que o jogador pode esquecer (pedido do usuário: idioma
    // concedido por Raça/Antecedente tem que entrar sozinho). Escolha LIVRE de
    // idioma (`languageChoice`) continua manual, via ChoicePicker em
    // StepIdiomas -- essa sim precisa de decisão do jogador.
    if (item?.languages) appliers.applyLanguages(item.languages);
  }

  // Aplica a escolha do traço "Variable Trait" (Custom Lineage, TCE) -- Visão
  // no Escuro OU perícia à escolha, nunca as duas (ver `race.variableTrait`
  // no banco). Sentidos são só um número: sobrescrever é seguro e idempotente
  // (diferente da perícia escolhida via ChoicePicker em StepPericias, que
  // preferimos NÃO tentar reverter sozinho ao trocar de opção -- mesma
  // limitação já aceita pra escolha de perícia de raça/antecedente em geral,
  // skillProficiencies é um Set achatado sem rastreio de fonte).
  function pickRaceVariableTrait(key) {
    const option = raceMatch?.variableTrait?.options?.find((o) => o.key === key);
    set("raceVariableTraitChoice", key);
    appliers.applySenses({ darkvision: option?.senses?.darkvision ?? deriveDarkvisionFeet(raceMatch?.traits) });
  }

  function pickBackground(item) {
    // Mesmo motivo de pickRace acima -- reverte o bônus de atributo do
    // antecedente ANTERIOR antes de trocar.
    appliers.revertAbilityBonusFor("background");
    set("background", item.name);
    setBackgroundMatch(item);
    set("backgroundRules", item?.rules ?? "");
    // Mesmo automatismo de pickRace acima -- idioma fixo do antecedente entra
    // sozinho, sem depender do clique em "Adicionar".
    if (item?.languages) appliers.applyLanguages(item.languages);
    // Talento de Origem (só existe em antecedente 2024) entra sozinho na
    // lista de feats — troca de antecedente no meio do caminho remove o
    // talento ATIVO do antecedente ANTERIOR (padrão OU já trocado via
    // `pickOriginFeat` abaixo — por isso `prev.originFeatOverride` primeiro,
    // não só `backgroundMatch?.originFeat`) antes de adicionar o novo padrão,
    // e reseta a troca (novo antecedente = novo padrão, a troca anterior não
    // faz mais sentido pra ele).
    setCharacter((prev) => {
      const previousOriginFeat = prev.originFeatOverride || backgroundMatch?.originFeat;
      let feats = prev.feats;
      if (previousOriginFeat) feats = feats.filter((f) => featName(f) !== previousOriginFeat);
      // Talento de Origem só existe em regra 2024 (mecanismo "Customizing
      // Your Origin" do PHB 2024) -- toda entrada vinda daqui é sempre
      // `rules:"2024"` por construção, nunca precisa checar/escolher.
      if (item.originFeat && !feats.some((f) => featName(f) === item.originFeat)) {
        feats = [...feats, { name: item.originFeat, rules: "2024" }];
      }
      return { ...prev, feats, originFeatOverride: null };
    });
  }

  // Troca o Talento de Origem pra outro (regra "Customizing Your Origin", PHB
  // 2024) -- chamado tanto pra trocar de verdade quanto pra "reverter ao
  // padrão" (nesse caso o próprio chamador passa `{name: backgroundMatch.
  // originFeat, rules:"2024"}` como `chosen`). Remove a entrada ATIVA de
  // `feats[]` (padrão ou já trocada antes) e põe a nova no lugar;
  // `originFeatOverride` só fica preenchido quando o nome escolhido DIFERE
  // do padrão do antecedente atual -- reverter pro padrão limpa o campo
  // (mesmo estado de "nunca trocou"). Recebe `{name, rules}` (nov/2026,
  // auditoria de talentos) -- antes só recebia o nome cru, sem jeito de
  // saber qual edição foi escolhida na troca.
  function pickOriginFeat(chosen) {
    if (!chosen?.name) return;
    setCharacter((prev) => {
      const current = prev.originFeatOverride || backgroundMatch?.originFeat;
      let feats = prev.feats;
      if (current && current !== chosen.name) feats = feats.filter((f) => featName(f) !== current);
      if (!feats.some((f) => featName(f) === chosen.name)) feats = [...feats, chosen];
      return { ...prev, feats, originFeatOverride: chosen.name === backgroundMatch?.originFeat ? null : chosen.name };
    });
  }


  // Slot de Melhoria de Atributo é identificado por `classIndex` (posição no
  // array `character.classes`, não um id estável — nenhuma lista deste
  // projeto usa id próprio, ver convenção geral). Remover uma classe ANTES
  // de outra na lista desloca o índice das que ficam depois — sem
  // reindexar aqui, uma escolha já feita numa classe de multiclasse podia
  // ficar presa num índice que passa a apontar pra OUTRA classe depois da
  // remoção (achado revisando o projeto a pedido do usuário). `onRemoveClass`
  // (ClassesInput.jsx) avisa qual índice sumiu antes do `onChange` normal:
  // reverte o efeito de qualquer slot QUE ERA daquela classe (não faz
  // sentido preservar escolha de uma classe que não existe mais) e desloca
  // pra baixo os índices de slot das classes que vinham depois dela.
  function handleRemoveClass(removedIndex) {
    const toRevert = character.abilityImprovements.filter((i) => i.classIndex === removedIndex);
    for (const improvement of toRevert) revertImprovement(improvement);

    // Mesma ideia de `revertImprovement`, mas pra Escolhas de Classe: a classe
    // removida pode ter sido a única fonte de alguma categoria (ex: remover o
    // Warlock deixaria Invocações escolhidas "penduradas" sem slot nenhum que
    // as justifique) -- corta o excesso do FIM da lista daquela categoria pro
    // tanto que a classe removida contribuía (`classChoices` não guarda
    // classIndex, então não dá pra saber COM CERTEZA qual escolha era "dela";
    // cortar do fim é uma aproximação razoável, mesmo espírito do resto do
    // wizard que já assume ordem estável dos cards).
    const removedCounts = categoryCountsForClass(
      classMatches[removedIndex]?.classData,
      classMatches[removedIndex]?.subclassData,
      character.classes[removedIndex]?.level ?? 1,
    );

    setCharacter((prev) => {
      let classChoices = prev.classChoices;
      for (const [category, info] of removedCounts) {
        const kept = classChoices.filter((c) => c.category !== category);
        const forCategory = classChoices.filter((c) => c.category === category);
        classChoices = [...kept, ...forCategory.slice(0, Math.max(0, forCategory.length - info.count))];
      }
      return {
        ...prev,
        classChoices,
        abilityImprovements: prev.abilityImprovements
          .filter((i) => i.classIndex !== removedIndex)
          .map((i) => (i.classIndex > removedIndex ? { ...i, classIndex: i.classIndex - 1 } : i)),
        // Mesma reindexação de abilityImprovements acima, mas pra Weapon
        // Mastery (`sourceKey: "class:<index>"`, ver utils/weaponMastery.js) --
        // bug real achado na revisão: sem isso, remover uma classe deixava a
        // escolha de maestria de outra classe (deslocada pro índice da
        // removida) invisível, enquanto a escolha da classe REMOVIDA
        // reaparecia "fantasma" grudada no novo índice.
        weaponMasteryChoices: (prev.weaponMasteryChoices ?? [])
          .filter((c) => c.sourceKey !== `class:${removedIndex}`)
          .map((c) => {
            const match = /^class:(\d+)$/.exec(c.sourceKey);
            if (!match) return c;
            const i = Number(match[1]);
            return i > removedIndex ? { ...c, sourceKey: `class:${i - 1}` } : c;
          }),
      };
    });
  }

  // Trocar Regras (2014<->2024) DEPOIS de já ter escolhido classe rebindava
  // silenciosamente pro item de MESMO NOME na edição nova (achado na revisão
  // completa do projeto): `allClasses` filtra por `character.rulesMode`, mas
  // `character.classes[].name` não era limpo -- o próximo render simplesmente
  // re-resolvia "Fighter" pro Fighter da OUTRA edição, sem avisar, deixando
  // `abilityImprovements`/`classChoices` já preenchidos descrevendo slots que
  // podem nem existir mais na edição nova. Em vez de deixar isso acontecer
  // invisível, zera a escolha de classe (e tudo que dependia dela) sempre que
  // a edição muda com alguma classe já escolhida -- mesmo espírito de
  // "reverte o efeito antes de trocar" já usado no resto do wizard (ver
  // revertImprovement/handleRemoveClass).
  function handleRulesModeChange(value) {
    if (value === character.rulesMode) return;
    // Regra base do PHB 2024 (ver StepIdiomas.jsx): todo personagem 2024 já
    // sabe Comum, garantido, sem depender de Raça/Antecedente (que no 2024
    // não concedem idioma nenhum sozinhos) -- mesmo automatismo de idioma
    // FIXO de Raça/Antecedente (pickRace/pickBackground acima), disparado
    // aqui porque é neste ponto que a edição 2024 é escolhida de verdade.
    if (value === "2024") appliers.applyLanguages("Common");
    if (!character.classes.some((c) => c.name)) {
      set("rulesMode", value);
      return;
    }
    for (const improvement of character.abilityImprovements) revertImprovement(improvement);
    setClassesMatches({});
    setCharacter((prev) => ({
      ...prev,
      rulesMode: value,
      classes: [{ name: "", rules: "", subclass: "", subclassRules: "", level: prev.classes[0]?.level ?? 1, hpRolls: [] }],
      abilityImprovements: [],
      classChoices: [],
      // Toda classe foi zerada acima -- qualquer escolha de Weapon Mastery
      // ligada a `class:<index>` (ver handleRemoveClass) fica órfã do mesmo
      // jeito que abilityImprovements/classChoices ficavam antes da correção
      // -- só "feat"/"reversed" (não dependem de classe) sobrevivem.
      weaponMasteryChoices: (prev.weaponMasteryChoices ?? []).filter((c) => !c.sourceKey.startsWith("class:")),
    }));
  }

  // Chaveado nos campos específicos que os `conditional` de STEP_DEFS realmente
  // leem (classes/abilities/abilityImprovements/feats/background(Rules)/
  // race(Rules)/weaponMasteryChoices/animalEnhancementChoices/classChoices/
  // rulesMode -- rastreado direto em abilityImprovementSlots/classChoiceSlots/
  // weaponProficiencySlots/weaponMasterySlots/animalEnhancementSlots/
  // openFeatChoiceSlots/hasActiveSpellcasting/computeGrantedSpells), não em
  // `character` inteiro. `set(key, value)` (abaixo) só faz um spread raso, então
  // campos não tocados mantêm a MESMA referência entre renders -- sem isso, digitar
  // em QUALQUER campo (nome, notas, aparência...) recalculava todas essas buscas em
  // `featsData`/`backgroundsData`/`racesData` (centenas de KB) a cada tecla, mesmo
  // sem nenhum desses 12 campos ter mudado.
  const visibleSteps = useMemo(
    () =>
      STEP_DEFS.filter(
        (step) => !step.conditional || step.conditional({ character, classMatches, raceMatch, backgroundMatch }),
      ),
    [
      character.classes,
      character.abilities,
      character.abilityImprovements,
      character.feats,
      character.background,
      character.backgroundRules,
      character.race,
      character.raceRules,
      character.weaponMasteryChoices,
      character.animalEnhancementChoices,
      character.classChoices,
      character.rulesMode,
      classMatches,
      raceMatch,
      backgroundMatch,
    ],
  );

  // Uma etapa condicional pode sumir enquanto é a etapa ATUAL (ex: preencher
  // o último talento de escolha livre da Raça faz a etapa Feats deixar de
  // valer a condição na hora). Sem isso, `findIndex` não achava mais a chave
  // e caía no fallback `0` — o wizard voltava pro INÍCIO (Regras) do nada,
  // achado ao vivo testando o corte da etapa Feats. Em vez de voltar,
  // avança pra próxima etapa que ainda existe na mesma posição ou depois de
  // onde a que sumiu estava (mantém a sensação de progresso pra frente).
  useEffect(() => {
    if (visibleSteps.some((step) => step.key === stepKey)) return;
    const originalIndex = STEP_DEFS.findIndex((step) => step.key === stepKey);
    const next = visibleSteps.find((step) => STEP_DEFS.indexOf(step) >= originalIndex) ?? visibleSteps[visibleSteps.length - 1];
    if (next) setStepKey(next.key);
  }, [visibleSteps, stepKey]);

  const stepIndex = Math.max(
    0,
    visibleSteps.findIndex((step) => step.key === stepKey),
  );
  const step = visibleSteps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === visibleSteps.length - 1;

  function set(key, value) {
    setCharacter((prev) => ({ ...prev, [key]: value }));
  }

  function setNested(group, key, value) {
    setCharacter((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }));
  }

  // Nível de uma classe DIMINUINDO (campo numérico da etapa Classe, editado
  // pra baixo) precisa desfazer qualquer Melhoria de Atributo/Talento que só
  // existia por causa do nível que deixou de existir -- mesmo problema (e
  // mesma correção, pruneImprovementsAbove) do LevelUpWizard: sem isso o
  // bônus de atributo ficava aplicado pra sempre em `character.abilities`
  // mesmo com o card já tendo sumido da etapa Melhorias (achado na revisão).
  function handleClassesChange(items) {
    items.forEach((row, index) => {
      const prevLevel = character.classes[index]?.level ?? 0;
      const nextLevel = row.level ?? 0;
      if (nextLevel < prevLevel) pruneImprovementsAbove(index, nextLevel);
    });
    set("classes", items);
  }

  // O nível-alvo escolhido na etapa 2 vira o nível da classe inicial (primeira
  // da lista) — se o jogador já tiver adicionado outras classes (multiclasse),
  // essas continuam com o nível próprio delas, ajustável na etapa de Classe.
  function updateTargetLevel(level) {
    setTargetLevel(level);
    setCharacter((prev) => ({
      ...prev,
      classes: prev.classes.map((row, index) => (index === 0 ? { ...row, level } : row)),
    }));
  }

  function goTo(index) {
    const clamped = Math.min(Math.max(index, 0), visibleSteps.length - 1);
    setStepKey(visibleSteps[clamped].key);
  }

  function goBack() {
    goTo(stepIndex - 1);
  }

  // Compartilhado entre "Concluir" (última etapa, modo criação) e "Salvar"
  // (sempre visível, modo edição) — mesma validação nos dois casos.
  function trySubmit() {
    if (!character.name?.trim()) {
      setNameRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "identidade"));
      return;
    }
    if (!character.race) {
      setRaceRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "raca"));
      return;
    }
    if (!character.background) {
      setBackgroundRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "antecedente"));
      return;
    }
    // Precisa de pelo menos 1 classe escolhida (com nível definido) -- sem
    // isso o personagem concluía com `classes: [{name: ""}]` e um nível
    // fantasma (a linha nunca escolhida ainda contava no total de nível, ver
    // filtro abaixo). Mesma linha cobre uma linha de multiclasse com classe
    // escolhida mas nível ainda em 0 (ver addRow em ClassesInput.jsx).
    if (!character.classes.some((c) => c.name) || character.classes.some((c) => c.name && (!c.level || c.level < 1))) {
      setClassRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "classes"));
      return;
    }
    // Faltava aqui no site (existia só no app) -- subclasse já disponível
    // no nível atual (ex: Fighter nível 3), mas ainda não escolhida.
    if (missingSubclassSlots(character, classMatches).length > 0) {
      setSubclassRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "classes"));
      return;
    }
    if (missingAbilityImprovementSlots(character, classMatches).length > 0) {
      setAbilityImprovementRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "melhorias"));
      return;
    }
    if (missingClassChoiceSlots(character, classMatches, featsData, backgroundsData).length > 0) {
      setClassChoiceRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "escolhas"));
      return;
    }
    if (missingWeaponProficiencySlots(character, racesData, featsData).length > 0) {
      setWeaponProficiencyRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "proficiencia"));
      return;
    }
    if (missingWeaponMasterySlots(character, classMatches, featsData).length > 0) {
      setWeaponMasteryRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "maestria"));
      return;
    }
    if (missingAnimalEnhancementSlots(character).length > 0) {
      setAnimalEnhancementRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "animalEnhancement"));
      return;
    }
    if (missingLanguageSlots(character, raceMatch, backgroundMatch, character.rulesMode) > 0) {
      setLanguageRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "idiomas"));
      return;
    }
    // Só a busca LIVRE de talento (openFeatChoiceSlots) -- `featsNeedGrantReview`
    // fica de fora de propósito: ela é "pegajosa" por design (ver comentário
    // onde é definida), continua true pra sempre mesmo depois do jogador já
    // ter aplicado a escolha, então bloquear "Concluir" com ela travaria todo
    // personagem com talento desse tipo, mesmo já resolvido.
    if (openFeatChoiceSlots(character, raceMatch, backgroundMatch) > 0) {
      setFeatRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "feats"));
      return;
    }
    if (
      missingSpellCaps(character, classMatches) ||
      missingSpellChoiceSlots(character, classMatches, featsData, optionalFeaturesData).length > 0
    ) {
      setSpellRequiredError(true);
      goTo(visibleSteps.findIndex((s) => s.key === "magias"));
      return;
    }
    // Raça com `sizeProgression` (tamanho que muda sozinho com o nível, ex:
    // Verdan) -- recalcula aqui, não só no level-up, porque dá pra criar um
    // personagem já num nível alto direto neste wizard (`ClassesInput`
    // aceita 1-20 de cara) -- sem isso, um Verdan criado já no nível 10
    // nasceria "Pequeno" por engano, tamanho nunca mais recalculado até o
    // próximo level-up. Mesma função usada em LevelUpWizard.jsx.
    // Filtra por `name` -- uma linha de multiclasse adicionada e depois
    // esvaziada não deve inflar o nível total.
    const totalLevel = (character.classes ?? []).filter((c) => c.name).reduce((sum, c) => sum + (Number(c.level) || 0), 0);
    const progressiveSize = resolveProgressiveSize(raceMatch?.sizeProgression, totalLevel);
    onSubmit(progressiveSize ? { ...character, size: progressiveSize } : character);
  }

  function goNext() {
    if (isLast) {
      trySubmit();
      return;
    }
    goTo(stepIndex + 1);
  }

  function renderStepBody() {
    switch (step.key) {
      case "regras":
        return <StepRegras rulesMode={character.rulesMode} onChange={handleRulesModeChange} />;
      case "nivel":
        return <StepNivel targetLevel={targetLevel} onChange={updateTargetLevel} />;
      case "raca":
        return (
          <StepRaca
            items={allRaces}
            value={character.race}
            selectedRules={character.raceRules}
            rulesMode={character.rulesMode}
            matched={raceMatch}
            onPick={pickRace}
            sizeValue={character.size}
            senses={character.senses}
            onChangeSenses={(senses) => set("senses", senses)}
            variableTraitChoice={character.raceVariableTraitChoice}
            onPickVariableTrait={pickRaceVariableTrait}
            appliers={appliers}
          />
        );
      case "antecedente":
        return (
          <StepAntecedente
            items={allBackgrounds}
            value={character.background}
            selectedRules={character.backgroundRules}
            rulesMode={character.rulesMode}
            matched={backgroundMatch}
            onPick={pickBackground}
            appliers={appliers}
            featsData={featsData}
            originFeatOverride={character.originFeatOverride}
            onPickOriginFeat={pickOriginFeat}
          />
        );
      case "classes":
        return (
          <ClassesInput
            variant="grid"
            classes={character.classes}
            classesData={allClasses}
            subclassesData={subclassesData}
            onChange={handleClassesChange}
            onApplyEquipment={appliers.applyEquipmentGrants}
            onApplySkills={appliers.applySkills}
            matches={classesMatches}
            onMatchesChange={setClassesMatches}
            onRemoveClass={handleRemoveClass}
          />
        );
      case "atributos":
        return (
          <StepAtributos
            abilities={character.abilities}
            onChange={(abilities) => set("abilities", abilities)}
            raceAbilityBonusPicks={character.raceAbilityBonusPicks}
            backgroundAbilityBonusPicks={character.backgroundAbilityBonusPicks}
            rollState={abilityRollState}
            onChangeRollState={setAbilityRollState}
          />
        );
      case "melhorias":
        return (
          <StepMelhorias
            slots={abilityImprovementSlots(character, classMatches)}
            abilities={character.abilities}
            abilityImprovements={character.abilityImprovements}
            featsData={featsData}
            onSetChoice={setImprovementChoice}
            onMoveChip={moveImprovementChip}
            onUnassignChip={unassignImprovementChip}
            onPickFeat={pickImprovementFeat}
            skillProficiencies={character.skillProficiencies}
            toolProficiencies={character.toolProficiencies}
            onApplySkills={appliers.applyFeatSkills}
            onApplyTools={appliers.applyFeatTools}
            onApplyAbilityBonus={appliers.applyAbilityBonusFor}
            onApplyResistance={appliers.applyFeatResistances}
          />
        );
      case "escolhas":
        return (
          <StepEscolhasDeClasse
            slots={classChoiceSlots(character, classMatches, featsData, backgroundsData)}
            classChoices={character.classChoices}
            optionalFeaturesData={optionalFeaturesData}
            featsData={featsData}
            character={character}
            onPick={setClassChoice}
            onClear={clearClassChoice}
            lessonsFeats={character.lessonsOfTheFirstOnesFeats}
            onPickLessonsFeat={pickLessonsFeat}
            onClearLessonsFeat={clearLessonsFeat}
            onRemoveLessonsOccurrence={removeLessonsOccurrence}
          />
        );
      case "proficiencia":
        return (
          <StepProficienciaDeArma
            slots={weaponProficiencySlots(character, racesData, featsData)}
            weaponProficiencies={character.weaponProficiencies ?? []}
            onPick={setWeaponProficiencyChoice}
            onClear={clearWeaponProficiencyChoice}
          />
        );
      case "maestria":
        return (
          <StepMaestriaDeArma
            slots={weaponMasterySlots(character, classMatches, featsData)}
            weaponMasteryChoices={character.weaponMasteryChoices ?? []}
            proficientKeys={resolveFixedWeaponProficiency(character, classMatches, racesData)}
            onPick={setWeaponMasteryChoice}
            onClear={clearWeaponMasteryChoice}
          />
        );
      case "animalEnhancement":
        return (
          <StepAnimalEnhancement
            slots={animalEnhancementSlots(character)}
            animalEnhancementChoices={character.animalEnhancementChoices ?? []}
            reversedChoices={reversedAnimalEnhancementChoices(character)}
            optionalFeaturesData={optionalFeaturesData}
            onPick={setAnimalEnhancementChoice}
            onClear={clearAnimalEnhancementChoice}
          />
        );
      case "pericias":
        return (
          <StepPericias
            skillProficiencies={character.skillProficiencies}
            skillExpertise={character.skillExpertise}
            onChangeSkills={(proficiencies, expertise) => {
              set("skillProficiencies", proficiencies);
              set("skillExpertise", expertise);
            }}
            toolProficiencies={character.toolProficiencies}
            onChangeTools={(tools) => set("toolProficiencies", tools)}
            raceMatch={effectiveRaceMatch}
            backgroundMatch={backgroundMatch}
            classMatches={classMatches}
            expertiseGrants={computeExpertiseGrants(character, classMatches, featsData)}
            appliers={appliers}
          />
        );
      case "idiomas":
        return (
          <StepIdiomas
            languages={character.languages}
            onChange={(languages) => set("languages", languages)}
            raceMatch={raceMatch}
            backgroundMatch={backgroundMatch}
            rulesMode={character.rulesMode}
            appliers={appliers}
          />
        );
      case "equipamento":
        return (
          <StepEquipamento
            currency={character.currency}
            onChangeCurrency={(currency) => set("currency", currency)}
            equipment={character.equipment}
            onChangeEquipment={(equipment) => set("equipment", equipment)}
          />
        );
      case "feats":
        return (
          <FeatsInput
            items={featsData}
            feats={character.feats}
            onChange={(feats) => set("feats", feats)}
            onApplySpells={appliers.applySpellChoices}
            onApplySkills={appliers.applyFeatSkills}
            onApplyTools={appliers.applyFeatTools}
            onApplyAbilityBonus={appliers.applyAbilityBonusFor}
            onApplyResistance={appliers.applyFeatResistances}
            onRevertGrants={(name) => {
              appliers.revertFeatGrants(name);
              appliers.revertAbilityBonusFor(`feat-${name}`);
            }}
            skillProficiencies={character.skillProficiencies}
            toolProficiencies={character.toolProficiencies}
            maxFeats={totalFeatSlots(character, raceMatch, backgroundMatch)}
            searchSlots={openFeatChoiceSlots(character, raceMatch, backgroundMatch)}
          />
        );
      case "magias":
        return (
          <StepMagias
            character={character}
            raceMatch={raceMatch}
            classMatches={classMatches}
            spells={character.spells}
            onChangeSpells={(spells) => set("spells", spells)}
            browserOpen={spellBrowserOpen}
            onToggleBrowser={setSpellBrowserOpen}
          />
        );
      case "identidade":
        return <StepIdentidade character={character} set={set} setNested={setNested} />;
      case "confirmacao":
        return <StepConfirmacao character={character} targetLevel={targetLevel} />;
      default:
        // As demais etapas entram uma por uma nas próximas partes do plano.
        return <StepPlaceholder stepKey={step.key} />;
    }
  }

  return (
    <div className="wizard">
      <WizardSummary character={character} targetLevel={targetLevel} />
      <div className="wizard-main">
        {/* Modo edição: menu de abas de livre navegação, sem noção de "já
            passou por aqui" (não existe uma ordem obrigatória a seguir) --
            só a etapa atual se destaca. Modo criação mantém o rastro
            visual de progresso (feito/atual/futuro), pedido original do
            wizard de criação. */}
        <ol className={`wizard-progress${editMode ? " wizard-progress-tabs" : ""}`}>
          {visibleSteps.map((s, index) => (
            <li
              key={s.key}
              className={
                index === stepIndex
                  ? "wizard-progress-current"
                  : !editMode && index < stepIndex
                    ? "wizard-progress-done"
                    : ""
              }
            >
              <button type="button" onClick={() => goTo(index)}>
                {s.label}
              </button>
            </li>
          ))}
        </ol>

        <h2>{step.title}</h2>
        <p className="wizard-blurb">{step.blurb}</p>
        {step.key === "identidade" && nameRequiredError && !character.name?.trim() && (
          <p className="error">Dê um nome ao personagem antes de concluir — sem nome, a ficha não sincroniza com o Foundry.</p>
        )}
        {step.key === "raca" && raceRequiredError && !character.race && (
          <p className="error">Escolha uma raça antes de concluir — a etapa "Raça" está incompleta.</p>
        )}
        {step.key === "antecedente" && backgroundRequiredError && !character.background && (
          <p className="error">Escolha um antecedente antes de concluir — a etapa "Antecedente" está incompleta.</p>
        )}
        {step.key === "classes" &&
          classRequiredError &&
          (!character.classes.some((c) => c.name) || character.classes.some((c) => c.name && (!c.level || c.level < 1))) && (
            <p className="error">Escolha pelo menos uma classe (com nível definido) antes de concluir — a etapa "Classe(s)" está incompleta.</p>
          )}
        {step.key === "classes" && subclassRequiredError && missingSubclassSlots(character, classMatches).length > 0 && (
          <p className="error">
            Escolha a subclasse de {missingSubclassSlots(character, classMatches).map(({ row }) => row.name).join(", ")} antes de
            concluir — já disponível no nível atual.
          </p>
        )}
        {step.key === "melhorias" && abilityImprovementRequiredError && missingAbilityImprovementSlots(character, classMatches).length > 0 && (
          <p className="error">Termine a Melhoria de Atributo (ou talento) pendente antes de concluir — a etapa "Melhorias" está incompleta.</p>
        )}
        {step.key === "escolhas" &&
          classChoiceRequiredError &&
          missingClassChoiceSlots(character, classMatches, featsData, backgroundsData).length > 0 && (
            <p className="error">
              Escolha{" "}
              {missingClassChoiceSlots(character, classMatches, featsData, backgroundsData)
                .map((m) => m.label)
                .join(", ")}{" "}
              antes de concluir — a etapa "Escolhas" está incompleta.
            </p>
          )}
        {step.key === "proficiencia" &&
          weaponProficiencyRequiredError &&
          missingWeaponProficiencySlots(character, racesData, featsData).length > 0 && (
            <p className="error">Escolha a proficiência com arma pendente antes de concluir — a etapa "Proficiência" está incompleta.</p>
          )}
        {step.key === "maestria" && weaponMasteryRequiredError && missingWeaponMasterySlots(character, classMatches, featsData).length > 0 && (
          <p className="error">Escolha a Weapon Mastery pendente antes de concluir — a etapa "Maestria" está incompleta.</p>
        )}
        {step.key === "animalEnhancement" && animalEnhancementRequiredError && missingAnimalEnhancementSlots(character).length > 0 && (
          <p className="error">Escolha o traço animal pendente antes de concluir — a etapa "Animal Enhancement" está incompleta.</p>
        )}
        {step.key === "idiomas" &&
          languageRequiredError &&
          missingLanguageSlots(character, raceMatch, backgroundMatch, character.rulesMode) > 0 && (
            <p className="error">
              Escolha os idiomas pendentes (concedidos por Raça/Antecedente ou pela regra base do 2024) antes de concluir — a
              etapa "Idiomas" está incompleta.
            </p>
          )}
        {step.key === "feats" && featRequiredError && openFeatChoiceSlots(character, raceMatch, backgroundMatch) > 0 && (
          <p className="error">Escolha o talento de escolha livre pendente antes de concluir — a etapa "Feats" está incompleta.</p>
        )}
        {step.key === "magias" &&
          spellRequiredError &&
          (missingSpellCaps(character, classMatches) ||
            missingSpellChoiceSlots(character, classMatches, featsData, optionalFeaturesData).length > 0) && (
            <p className="error">
              Complete as magias conhecidas/preparadas (truques, magias, preparo e escolhas de subclasse/talento/escolha de
              classe) antes de concluir — a etapa "Magias" está incompleta.
            </p>
          )}

        <div className="wizard-step-body">{renderStepBody()}</div>

        <div className="wizard-nav">
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          {editMode ? (
            // Edição não tem "última etapa" que conclui -- o menu acima já
            // deixa toda etapa acessível a qualquer momento, então "Salvar"
            // fica sempre disponível, não só depois de percorrer tudo.
            <div className="wizard-nav-right">
              <button type="button" onClick={trySubmit}>
                Salvar
              </button>
            </div>
          ) : (
            <div className="wizard-nav-right">
              <button type="button" onClick={goBack} disabled={isFirst}>
                Voltar
              </button>
              {!isLast && (
                <button type="button" className="wizard-skip" onClick={goNext}>
                  Pular
                </button>
              )}
              <button type="button" onClick={goNext}>
                {isLast ? "Concluir" : "Próximo"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
