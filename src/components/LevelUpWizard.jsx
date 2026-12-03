import { useMemo, useState } from "react";
import { createEmptyCharacter, resolveProgressiveSize } from "../schema/character";
import { StepSelecionarNiveis } from "./wizard/StepSelecionarNiveis";
import { StepPericias } from "./wizard/StepPericias";
import { StepMelhorias } from "./wizard/StepMelhorias";
import { StepEscolhasDeClasse } from "./wizard/StepEscolhasDeClasse";
import { StepMaestriaDeArma } from "./wizard/StepMaestriaDeArma";
import { StepProficienciaDeArma } from "./wizard/StepProficienciaDeArma";
import { StepAnimalEnhancement } from "./wizard/StepAnimalEnhancement";
import { StepMagias } from "./wizard/StepMagias";
import { SubclassGainsView } from "./wizard/SubclassGainsView";
import { SubclassPicker } from "./SubclassPicker";
import { HpRollPicker } from "./HpRollPicker";
import { FoundrySheetView } from "./FoundrySheetView";
import { abilityImprovementSlots, classChoiceSlots } from "./CharacterCreationWizard";
import { weaponMasterySlots, resolveFixedWeaponProficiency } from "../utils/weaponMastery";
import { weaponProficiencySlots } from "../utils/weaponProficiency";
import { animalEnhancementSlots, reversedAnimalEnhancementChoices } from "../utils/animalEnhancement";
import { resolveClassMatches } from "../schema/resolveClassMatches";
import { computeExpertiseGrants } from "../utils/expertiseGrants";
import { computeGrantedSpells, computeSubclassSpellChoices, computeFeatSpellChoices } from "../schema/grantedSpells";
import { hasActiveSpellcasting } from "../schema/spellProgression";
import { computeHitPoints } from "../utils/computeHitPoints";
import { subclassChoicePending, subclassGainBlocks } from "../utils/levelUpSubclass";
import { useCharacterAppliers } from "../hooks/useCharacterAppliers";
import { useAbilityImprovements } from "../hooks/useAbilityImprovements";
import { useClassChoices } from "../hooks/useClassChoices";
import { useLessonsOfTheFirstOnes } from "../hooks/useLessonsOfTheFirstOnes";
import { useWeaponMasteryChoices } from "../hooks/useWeaponMasteryChoices";
import { useWeaponProficiencyChoices } from "../hooks/useWeaponProficiencyChoices";
import { useAnimalEnhancementChoices } from "../hooks/useAnimalEnhancementChoices";
import featsData from "../data/content/feats.json";
import optionalFeaturesData from "../data/content/optionalfeatures.json";
import classesData from "../data/content/classes.json";
import { isClassRulesCompatible } from "../schema/classEditions";
import subclassesData from "../data/content/subclasses.json";
import racesData from "../data/content/races.json";
import backgroundsData from "../data/content/backgrounds.json";

// Níveis de PV ainda pendentes de escolha (média/rolagem) nesta subida —
// classe ORIGINAL (index 0, já tinha nível ≥1 antes) só precisa escolher a
// partir do nível seguinte ao que já tinha (nível 1 dela já foi resolvido
// como PV máximo faz tempo); qualquer outra classe multiclasse — já existente
// ou adicionada NESTA sessão de level-up — precisa escolher desde o nível
// 1 dela, se esse nível ainda não tinha sido "vivido" antes.
function pendingHpLevels(originalLevel, newLevel, isOriginalClass) {
  const start = isOriginalClass ? Math.max(originalLevel + 1, 2) : originalLevel + 1;
  const levels = [];
  for (let lvl = start; lvl <= newLevel; lvl++) levels.push(lvl);
  return levels;
}

const STEP_DEFS = [
  {
    key: "niveis",
    label: "Níveis",
    title: "Selecionar Níveis",
    blurb:
      "Marque até que nível cada classe deve subir (níveis já alcançados aparecem travados). " +
      "Dá pra multiclassar adicionando uma classe nova. O nível total do personagem nunca passa de 20.",
  },
  {
    key: "subclasse",
    label: "Subclasse",
    title: "Subclasse",
    blurb:
      "A subclasse é escolhida no nível em que a classe a libera (obrigatória) e nunca muda depois. Quando a subclasse já " +
      "escolhida concede algo nos níveis novos — features, magias, escolhas —, aparece aqui o que você recebe.",
    conditional: ({ pendingSubclassRows, subclassGainRows }) => pendingSubclassRows.length > 0 || subclassGainRows.length > 0,
  },
  {
    key: "pericias",
    label: "Perícias",
    title: "Perícias e Ferramentas",
    blurb:
      "Se você multiclassou pra uma classe nova, ela concede proficiência em perícias e/ou ferramentas — escolha aqui " +
      "(equipamento inicial NÃO entra: só a primeira classe do personagem concede equipamento de início). " +
      "Se uma classe que você já tinha chegou num nível que concede Expertise, marque aqui também — dobra o bônus de " +
      "proficiência numa perícia em que o personagem já é proficiente.",
    // Aparece OU pra classe ADICIONADA nesta sessão (índice >= originalLevels.length)
    // -- classe que já existia antes já teve essa escolha resolvida na criação/level-up
    // anterior; reabrir aqui de novo deixaria escolher em dobro (skillProficiencies é
    // lista achatada, sem rastreio de origem) -- OU quando alguma classe (nova ou já
    // existente) cruzou um nível novo de Expertise nesta sessão (achado real: a etapa
    // nunca aparecia pra Bardo/Ladino/Patrulheiro subindo dentro da MESMA classe,
    // só multiclasse -- Expertise por nível normal nunca tinha jeito de ser marcada).
    conditional: ({ hasNewClassGrants, hasNewExpertiseSlots }) => hasNewClassGrants || hasNewExpertiseSlots,
  },
  {
    key: "pv",
    label: "PV",
    title: "Pontos de Vida",
    blurb: "Escolha média ou rolagem pra cada nível novo.",
    conditional: ({ pendingHp }) => pendingHp.length > 0,
  },
  {
    key: "melhorias",
    label: "Melhorias",
    title: "Melhoria de Atributo / Talento",
    blurb: "Os níveis novos liberaram Melhoria de Atributo ou Talento — escolha abaixo.",
    conditional: ({ hasNewImprovementSlots }) => hasNewImprovementSlots,
  },
  {
    key: "escolhas",
    label: "Escolhas de Classe",
    title: "Escolhas de Classe",
    blurb: "Estilo de Luta, Metamagia, Invocações, Manobras ou Infusões liberadas pelos níveis novos.",
    conditional: ({ hasNewChoiceSlots }) => hasNewChoiceSlots,
  },
  {
    key: "proficiencia",
    label: "Proficiência",
    title: "Proficiência com Arma",
    blurb: "Um talento novo (Weapon Master, PHB 2014) liberou proficiência com arma à escolha.",
    conditional: ({ hasNewWeaponProficiencySlots }) => hasNewWeaponProficiencySlots,
  },
  {
    key: "maestria",
    label: "Maestria",
    title: "Weapon Mastery (2024)",
    blurb: "Os níveis novos liberaram mais armas com propriedade de maestria ativa (Fighter/Barbarian) ou o talento Weapon Master.",
    conditional: ({ hasNewWeaponMasterySlots }) => hasNewWeaponMasterySlots,
  },
  {
    key: "animalEnhancement",
    label: "Animal Enhancement",
    title: "Animal Enhancement (Simic Hybrid)",
    blurb: "O nível 5 liberou a segunda escolha de Animal Enhancement (Simic Hybrid, GGR).",
    conditional: ({ hasNewAnimalEnhancementSlots }) => hasNewAnimalEnhancementSlots,
  },
  {
    key: "magias",
    label: "Magias",
    title: "Magias",
    blurb: "Truques/magias conhecidas ou espaço de preparo novos com o nível.",
    // Mesmo motivo do CharacterCreationWizard: sem isso, uma raça com magia
    // concedida (ex: Erina Spiritfarer) nunca mostrava o aviso de "Concedidas
    // automaticamente" num personagem sem nenhuma classe conjuradora. Terceira
    // condição (`computeSubclassSpellChoices`) é a mesma correção que também
    // faltava pra escolha de magia FIXA de subclasse (ex: Black Magic do
    // Pugilist/Hand of Dread) -- sem `spellcasting` real nem grant nomeável,
    // as duas primeiras condições nunca bastavam pra essa etapa aparecer.
    // Quarta condição (`computeFeatSpellChoices`) é a mesma correção pro caso
    // de um talento com pool de escolha (Magic Initiate etc.) ser trocado por
    // bônus de atributo NESTE level-up.
    conditional: ({ character, classMatches, raceMatch }) =>
      hasActiveSpellcasting(character, classMatches) ||
      computeGrantedSpells({ character, raceMatch, classMatches, featsData, optionalFeaturesData }).length > 0 ||
      computeSubclassSpellChoices(character, classMatches).length > 0 ||
      computeFeatSpellChoices(character, featsData).length > 0,
  },
  {
    key: "confirmacao",
    label: "Confirmação",
    title: "Confirmação",
    blurb:
      'Revise antes de concluir. A ficha de ANTES do level-up é preservada como um card à parte, marcado "Original" — ' +
      "esta aqui é a que segue em frente.",
  },
];

export function LevelUpWizard({ initialCharacter, onSubmit, onCancel }) {
  // Mescla com os padrões (mesmo padrão de CharacterCreationWizard.jsx) --
  // personagem mais antigo que um campo novo do schema (ex: skillExpertise)
  // chega sem essa chave, e `.includes` num array undefined quebra a tela na
  // hora de marcar Expertise (achado real, ver SkillsInput.jsx). Continua
  // clonando fundo (JSON round-trip) depois de mesclar -- o wizard nunca deve
  // mutar `initialCharacter` por referência.
  const [character, setCharacter] = useState(() =>
    JSON.parse(JSON.stringify({ ...createEmptyCharacter(), ...initialCharacter })),
  );
  const [originalLevels] = useState(() => (initialCharacter.classes ?? []).map((c) => c.level ?? 1));
  // Subclasse não muda depois de escolhida: só escolhe quem ainda não tinha ao abrir o assistente E cuja classe atravessa
  // o nível de subclasse nesta subida.
  const [originalSubclasses] = useState(() => (initialCharacter.classes ?? []).map((c) => c.subclass || ""));
  // Escolhas já resolvidas ANTES de abrir este wizard (criação ou level-up
  // anterior) -- fotografadas uma vez no mount, nunca atualizadas depois.
  // Usado só pra travar essas posições específicas nas etapas de escolha
  // abaixo (Melhorias/Escolhas de Classe/Maestria/Proficiência/Animal
  // Enhancement): o jogador não pode reabrir uma decisão de uma sessão
  // passada, só preencher o que é NOVO nesta subida. Bug real achado (set/2026):
  // nenhuma dessas etapas tinha esse conceito -- todo slot (velho ou novo) era
  // renderizado igualmente editável, deixando trocar o atributo/talento de um
  // ASI escolhido há vários níveis só por abrir o wizard de novo.
  const [originalAbilityImprovements] = useState(() => initialCharacter.abilityImprovements ?? []);
  const [originalClassChoices] = useState(() => initialCharacter.classChoices ?? []);
  const [originalWeaponMasteryChoices] = useState(() => initialCharacter.weaponMasteryChoices ?? []);
  const [originalWeaponProficiencyChoices] = useState(() => initialCharacter.weaponProficiencies ?? []);
  const [originalAnimalEnhancementChoices] = useState(() => initialCharacter.animalEnhancementChoices ?? []);
  // `classIndex-level` -- mesma chave de identidade já usada em StepMelhorias/
  // useAbilityImprovements.
  const lockedImprovementKeys = useMemo(
    () => new Set(originalAbilityImprovements.map((i) => `${i.classIndex}-${i.level}`)),
    [originalAbilityImprovements],
  );
  // Categoria/sourceKey -> quantas posições (índices 0..N-1) já existiam antes
  // desta sessão -- `classChoices`/`weaponMasteryChoices`/`weaponProficiencyChoices`
  // são listas achatadas por categoria/fonte, na mesma ORDEM que os Steps já
  // usam pra recortar `chosenNames`/`weapons`/`slot.chosen` (ver StepEscolhasDeClasse/
  // StepMaestriaDeArma/StepProficienciaDeArma) -- contar quantas entradas
  // ORIGINAIS existem por chave reproduz exatamente até que posição ficou
  // decidida antes de abrir o wizard.
  function countByKey(list, keyFn) {
    const counts = new Map();
    for (const item of list) counts.set(keyFn(item), (counts.get(keyFn(item)) ?? 0) + 1);
    return counts;
  }
  const lockedClassChoiceCounts = useMemo(
    () => countByKey(originalClassChoices, (c) => c.category),
    [originalClassChoices],
  );
  const lockedWeaponMasteryCounts = useMemo(
    () => countByKey(originalWeaponMasteryChoices, (c) => c.sourceKey),
    [originalWeaponMasteryChoices],
  );
  const lockedWeaponProficiencyCounts = useMemo(
    () => countByKey(originalWeaponProficiencyChoices, (c) => c.sourceKey),
    [originalWeaponProficiencyChoices],
  );
  const lockedAnimalEnhancementKeys = useMemo(
    () => new Set(originalAnimalEnhancementChoices.map((c) => c.slotKey)),
    [originalAnimalEnhancementChoices],
  );
  const [classesMatches, setClassesMatches] = useState(() =>
    resolveClassMatches(initialCharacter.classes, initialCharacter.rulesMode),
  );
  const [stepKey, setStepKey] = useState(STEP_DEFS[0].key);
  const [spellBrowserOpen, setSpellBrowserOpen] = useState(false);

  // Ver classEditions.js -- só trava por edição quando as DUAS versões
  // existem de verdade (classe homebrew de edição única continua disponível
  // pra qualquer rulesMode).
  const allClassesForAdd = character.rulesMode
    ? classesData.filter((c) => isClassRulesCompatible(c, character.rulesMode))
    : classesData;
  const usedNames = new Set(character.classes.map((c) => c.name).filter(Boolean));
  const addableClasses = allClassesForAdd.filter((c) => !usedNames.has(c.name));

  const appliers = useCharacterAppliers(setCharacter);
  const { setImprovementChoice, moveImprovementChip, unassignImprovementChip, pickImprovementFeat, pruneImprovementsAbove } = useAbilityImprovements(
    character,
    setCharacter,
    appliers,
  );
  const { setClassChoice, clearClassChoice } = useClassChoices(setCharacter);
  const { pickFeat: pickLessonsFeat, clearFeat: clearLessonsFeat, removeOccurrence: removeLessonsOccurrence } =
    useLessonsOfTheFirstOnes(setCharacter);
  const { setWeaponMasteryChoice, clearWeaponMasteryChoice } = useWeaponMasteryChoices(setCharacter);
  const { setWeaponProficiencyChoice, clearWeaponProficiencyChoice } = useWeaponProficiencyChoices(setCharacter);
  const { setAnimalEnhancementChoice, clearAnimalEnhancementChoice } = useAnimalEnhancementChoices(setCharacter);

  function setLevel(index, level) {
    const clamped = Math.max(0, level);
    // Desmarcar um nível já preenchido (ASI/talento escolhido na etapa
    // Melhorias) precisa desfazer o que já foi aplicado -- senão o bônus de
    // atributo (ou o talento) fica pra sempre em `character.abilities`/
    // `character.feats`, mesmo o card correspondente já tendo sumido da
    // lista de etapas (ver pruneImprovementsAbove em useAbilityImprovements.js).
    pruneImprovementsAbove(index, clamped);
    setCharacter((prev) => ({
      ...prev,
      classes: prev.classes.map((row, i) => (i === index ? { ...row, level: clamped } : row)),
    }));
  }

  function addClass(item) {
    const newIndex = character.classes.length;
    setCharacter((prev) => ({
      ...prev,
      classes: [...prev.classes, { name: item.name, rules: item.rules ?? "", subclass: "", subclassRules: "", level: 0, hpRolls: [] }],
    }));
    setClassesMatches((prev) => ({ ...prev, [newIndex]: { classData: item, subclassData: null } }));
  }

  function setHpRoll(index, level, mode) {
    setCharacter((prev) => {
      const row = prev.classes[index];
      const hpRolls = Array.from({ length: Math.max((row.hpRolls ?? []).length, level) }, (_, i) => row.hpRolls?.[i] ?? null);
      hpRolls[level - 1] = mode;
      return { ...prev, classes: prev.classes.map((r, i) => (i === index ? { ...r, hpRolls } : r)) };
    });
  }

  function pickSubclass(index, item) {
    setCharacter((prev) => ({
      ...prev,
      classes: prev.classes.map((row, i) => (i === index ? { ...row, subclass: item.name, subclassRules: item.rules ?? "" } : row)),
    }));
    setClassesMatches((prev) => ({ ...prev, [index]: { ...prev[index], subclassData: item } }));
  }

  const classMatches = classesMatches;
  // Level-up nunca troca raça (só a etapa de Criação tem picker de Raça) --
  // resolvido aqui só pro aviso de "Magias Concedidas" (StepMagias) e pra
  // ficha final (FoundrySheetView) saberem o que a raça já concede.
  const raceMatch = useMemo(
    () =>
      racesData.find((r) => r.name === character.race && r.rules === character.raceRules) ??
      racesData.find((r) => r.name === character.race) ??
      null,
    [character.race, character.raceRules],
  );

  // PV máximo ao vivo no resumo -- mesmo padrão de CharacterCreationWizard.jsx,
  // atualiza sozinho conforme o jogador escolhe Média/Rolar em cada nível novo.
  const computedHpMax = useMemo(
    () => computeHitPoints(character, { classesData }),
    [character.classes, character.abilities?.con, character.feats, character.race, character.raceRules],
  );

  // Todo este bloco (que chama cada slot-finder DUAS vezes -- uma pra `character`,
  // outra pra `beforeCharacter` -- só pra saber se algo ficou disponível DE NOVO
  // nesta subida de nível) rodava sem memoização nenhuma, a cada render, mesmo
  // digitando num campo sem nenhuma relação (ex: notas/aparência). Chaveado nos
  // campos mecânicos específicos que cada slot-finder lê (mesmo levantamento feito
  // pro `visibleSteps` de CharacterCreationWizard.jsx, S1 do plano de otimização) --
  // `originalLevels` é `useState` fixado uma vez no mount, nunca muda de verdade,
  // mas entra no array por completude.
  const {
    pendingHp,
    improvementSlots,
    hasNewImprovementSlots,
    expertiseSlotsNow,
    hasNewExpertiseSlots,
    choiceSlots,
    hasNewChoiceSlots,
    weaponMasterySlotsNow,
    hasNewWeaponMasterySlots,
    weaponProficiencySlotsNow,
    hasNewWeaponProficiencySlots,
    animalEnhancementSlotsNow,
    hasNewAnimalEnhancementSlots,
    eligibleSubclassRows,
    newClassGrantsMatches,
    hasNewClassGrants,
  } = useMemo(() => {
    // A PRESENÇA de cada etapa (aba visível) precisa depender só do NÍVEL
    // (antes vs depois), nunca de quanto já foi respondido -- checar "ainda
    // falta escolher algo" fazia a aba sumir no exato instante que o jogador
    // começava a preencher (ex: clicar "+2 num atributo" sem ainda arrastar o
    // chip já contava como "resolvido", escondendo a aba Melhorias e jogando o
    // wizard de volta pra etapa 1 no meio da escolha -- achado testando ao
    // vivo). `beforeCharacter` congela os níveis originais (sem tocar
    // `abilityImprovements`/`classChoices`) só pra essa comparação.
    const beforeCharacter = { ...character, classes: character.classes.map((row, i) => ({ ...row, level: originalLevels[i] ?? 0 })) };

    const improvementSlots = abilityImprovementSlots(character, classMatches);
    const hasNewImprovementSlots = improvementSlots.length > abilityImprovementSlots(beforeCharacter, classMatches).length;

    const expertiseSlotsNow = computeExpertiseGrants(character, classMatches, featsData);
    // Limitação aceita (nov/2026, porte de talento pra este cálculo):
    // `beforeCharacter` só congela o NÍVEL de classe anterior a esta sessão,
    // não os `feats` (continuam a mesma referência de `character.feats`) --
    // se o slot extra vier só de um talento escolhido NESTA MESMA sessão
    // (ex: ASI trocado por Boon of Skill em StepMelhorias), a comparação não
    // detecta como "novo" e a etapa "Perícias" pode ficar oculta nesta
    // sessão de level-up (`visibleSteps` filtra por `conditional`) -- mesma
    // limitação estrutural que `hasNewChoiceSlots`/`hasNewImprovementSlots`
    // já tinham pra qualquer coisa ligada a talento recém-escolhido, não é
    // regressão nova. Caso raro (precisa o PRÓPRIO talento de ASI já
    // conceder Expertise sem nenhum outro gatilho de classe no mesmo nível).
    const hasNewExpertiseSlots = expertiseSlotsNow.length > computeExpertiseGrants(beforeCharacter, classMatches, featsData).length;

    const choiceSlots = classChoiceSlots(character, classMatches, featsData, backgroundsData);
    const totalChoiceCount = (slots) => slots.reduce((sum, s) => sum + s.count, 0);
    const hasNewChoiceSlots = totalChoiceCount(choiceSlots) > totalChoiceCount(classChoiceSlots(beforeCharacter, classMatches, featsData, backgroundsData));

    const weaponMasterySlotsNow = weaponMasterySlots(character, classMatches, featsData);
    const hasNewWeaponMasterySlots =
      totalChoiceCount(weaponMasterySlotsNow) > totalChoiceCount(weaponMasterySlots(beforeCharacter, classMatches, featsData));

    const weaponProficiencySlotsNow = weaponProficiencySlots(character, racesData, featsData);
    const hasNewWeaponProficiencySlots =
      totalChoiceCount(weaponProficiencySlotsNow) > totalChoiceCount(weaponProficiencySlots(beforeCharacter, racesData, featsData));

    const animalEnhancementSlotsNow = animalEnhancementSlots(character);
    const hasNewAnimalEnhancementSlots = animalEnhancementSlotsNow.length > animalEnhancementSlots(beforeCharacter).length;

    const pendingHp = [];
    character.classes.forEach((row, index) => {
      const levels = pendingHpLevels(originalLevels[index] ?? 0, row.level ?? 0, index === 0);
      for (const level of levels) pendingHp.push({ classIndex: index, level, className: row.name });
    });

    // A escolha só existe na subida que ATRAVESSA o nível de subclasse da classe (nível da CLASSE, não do personagem) e
    // só pra quem ainda não tinha subclasse. Não existe escolher tarde nem trocar depois.
    const eligibleSubclassRows = character.classes
      .map((row, index) => ({ row, index }))
      .filter(({ row, index }) => !originalSubclasses[index] && subclassChoicePending(classMatches[index]?.classData, originalLevels[index], row.level));

    // Índice >= originalLevels.length = classe que não existia antes desta
    // sessão (entrou via "Adicionar classe"). Só ela pode ter concessão de
    // perícia/ferramenta ainda em aberto -- uma classe que já existia teve
    // isso resolvido na criação (ou num level-up anterior). EQUIPAMENTO fica
    // de fora de propósito (`equipmentSlots` removido do classData copiado) --
    // achado testando ao vivo: pelas regras de multiclasse, só a PRIMEIRA
    // classe do personagem concede equipamento inicial; mostrar o picker de
    // equipamento pra classe multiclassada deixava escolher uma 2ª arma/mochila
    // que a regra não concede, e pior, duplicava item que o personagem já
    // possuía (ex: já tinha "Shortbow" antes, ganhava outro "Shortbow" do
    // equipmentSlots do Ladino) -- sem esse corte, `equipment` acumulava cópia
    // sobre cópia a cada classe nova adicionada num level-up.
    // `classMatches` aqui é OBJETO indexado por posição (não array, ver
    // `const classMatches = classesMatches` acima) -- StepPericias espera
    // array, por isso o `character.classes.map` (não `classMatches.map`).
    const newClassGrantsMatches = character.classes.map((_, index) => {
      const match = classMatches[index];
      // Classe já existia (não é nova nesta sessão) -- a única concessão que ainda pode
      // estar em aberto é a da SUBCLASSE, se ela está sendo escolhida justo nesta subida
      // (ver `eligibleSubclassRows` acima). Achado auditando o Bardo do zero: a escolha de
      // perícia da subclasse (ex: College of Lore, "três perícias à escolha") nunca tinha
      // UI nenhuma aqui nem na criação -- só a da CLASSE era considerada.
      if (index < originalLevels.length) {
        const subclassEligible = eligibleSubclassRows.some((r) => r.index === index);
        if (!subclassEligible || !match?.subclassData) return null;
        return { classData: null, subclassData: match.subclassData };
      }
      if (!match?.classData) return match;
      return { ...match, classData: { ...match.classData, equipmentSlots: [] } };
    });
    const hasNewClassGrants = newClassGrantsMatches.some((match) => {
      const cd = match?.classData;
      const sd = match?.subclassData;
      const hasClassGrant = cd && (cd.skillChoice || cd.toolChoice || cd.skills?.length > 0 || cd.tools?.length > 0);
      const hasSubclassGrant = sd && (sd.skillChoice || sd.toolChoice || sd.skills?.length > 0 || sd.tools?.length > 0);
      return hasClassGrant || hasSubclassGrant;
    });

    return {
      pendingHp,
      improvementSlots,
      hasNewImprovementSlots,
      expertiseSlotsNow,
      hasNewExpertiseSlots,
      choiceSlots,
      hasNewChoiceSlots,
      weaponMasterySlotsNow,
      hasNewWeaponMasterySlots,
      weaponProficiencySlotsNow,
      hasNewWeaponProficiencySlots,
      animalEnhancementSlotsNow,
      hasNewAnimalEnhancementSlots,
      eligibleSubclassRows,
      newClassGrantsMatches,
      hasNewClassGrants,
    };
  }, [
    character.classes,
    character.abilityImprovements,
    character.feats,
    character.background,
    character.backgroundRules,
    character.classChoices,
    character.weaponMasteryChoices,
    character.weaponProficiencyChoices,
    character.animalEnhancementChoices,
    character.race,
    character.raceRules,
    classMatches,
    originalLevels,
    originalSubclasses,
  ]);

  // O que a subclasse (já escolhida, ou escolhida agora) concede nos níveis novos.
  const subclassBlocks = useMemo(
    () => subclassGainBlocks({ character, classMatches, originalLevels }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [character.classes, character.abilities, classMatches, originalLevels],
  );
  const subclassGainRows = [...new Set(subclassBlocks.map((block) => block.classIndex))].map((index) => ({ row: character.classes[index], index }));
  const subclassMissing = eligibleSubclassRows.some(({ row }) => !row.subclass);

  const conditionalCtx = {
    subclassGainRows,
    character,
    raceMatch,
    pendingHp,
    hasNewImprovementSlots,
    hasNewExpertiseSlots,
    hasNewChoiceSlots,
    hasNewWeaponMasterySlots,
    hasNewWeaponProficiencySlots,
    hasNewAnimalEnhancementSlots,
    pendingSubclassRows: eligibleSubclassRows,
    classMatches,
    hasNewClassGrants,
  };

  // Só a etapa "magias" lê `character`/`classMatches`/`raceMatch` direto (via
  // hasActiveSpellcasting/computeGrantedSpells) -- as outras só leem os booleans/
  // arrays já derivados acima (que por sua vez já são o resultado memoizado).
  const visibleSteps = useMemo(
    () => STEP_DEFS.filter((step) => !step.conditional || step.conditional(conditionalCtx)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      raceMatch,
      classMatches,
      pendingHp,
      hasNewImprovementSlots,
      hasNewExpertiseSlots,
      hasNewChoiceSlots,
      hasNewWeaponMasterySlots,
      hasNewWeaponProficiencySlots,
      hasNewAnimalEnhancementSlots,
      eligibleSubclassRows,
      subclassBlocks,
      hasNewClassGrants,
      character.classes,
      character.abilities,
      character.feats,
      character.classChoices,
      character.rulesMode,
    ],
  );

  const stepIndex = Math.max(
    0,
    visibleSteps.findIndex((s) => s.key === stepKey),
  );
  const step = visibleSteps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === visibleSteps.length - 1;

  // Escolha de subclasse pendente é obrigatória: não passa da etapa Subclasse (nem por Próximo, nem pelas abas) sem escolher.
  const subclassStepIndex = visibleSteps.findIndex((st) => st.key === "subclasse");
  const subclassLockIndex = subclassMissing && subclassStepIndex >= 0 ? subclassStepIndex : Infinity;

  function goTo(index) {
    if (index > subclassLockIndex) return;
    const clamped = Math.min(Math.max(index, 0), visibleSteps.length - 1);
    setStepKey(visibleSteps[clamped].key);
  }
  function goBack() {
    goTo(stepIndex - 1);
  }
  function goNext() {
    if (stepIndex >= subclassLockIndex) return;
    if (isLast) {
      // Classe adicionada nesta sessão mas nunca marcada (ficou em nível 0)
      // não faz sentido entrar na ficha final -- descarta antes de submeter.
      // Descartar desloca o índice de qualquer classe que vinha DEPOIS dela
      // -- sem reindexar `abilityImprovements`/`weaponMasteryChoices` (que
      // guardam a escolha por `classIndex`/`sourceKey:"class:<index>"`) junto,
      // a escolha de uma classe multiclasse que sobreviveu ficava presa num
      // índice que passa a apontar pra OUTRA classe (bug real achado na
      // revisão: mesmo problema que handleRemoveClass do wizard de Criação já
      // resolve, nunca replicado aqui pro descarte no submit).
      const indexMap = new Map();
      let nextIndex = 0;
      character.classes.forEach((row, i) => {
        if ((row.level ?? 0) > 0) {
          indexMap.set(i, nextIndex);
          nextIndex++;
        }
      });
      const classes = character.classes.filter((row) => (row.level ?? 0) > 0);
      const abilityImprovements = character.abilityImprovements
        .filter((improvement) => indexMap.has(improvement.classIndex))
        .map((improvement) => ({ ...improvement, classIndex: indexMap.get(improvement.classIndex) }));
      const weaponMasteryChoices = (character.weaponMasteryChoices ?? [])
        .map((choice) => {
          const match = /^class:(\d+)$/.exec(choice.sourceKey);
          if (!match) return choice;
          const oldIndex = Number(match[1]);
          if (!indexMap.has(oldIndex)) return null;
          return { ...choice, sourceKey: `class:${indexMap.get(oldIndex)}` };
        })
        .filter(Boolean);
      // Raça com `sizeProgression` (tamanho que muda sozinho com o nível, ex:
      // Verdan — Pequeno até o 4º, Médio a partir do 5º) — recalcula contra o
      // NOVO nível total (`classes` já filtrada/reindexada acima), não o
      // antigo. Mesma função usada em CharacterCreationWizard.jsx.
      const newTotalLevel = classes.reduce((sum, c) => sum + (Number(c.level) || 0), 0);
      const progressiveSize = resolveProgressiveSize(raceMatch?.sizeProgression, newTotalLevel);
      onSubmit({
        ...character, classes, abilityImprovements, weaponMasteryChoices,
        ...(progressiveSize ? { size: progressiveSize } : {}),
      });
      return;
    }
    goTo(stepIndex + 1);
  }

  function renderStepBody() {
    switch (step.key) {
      case "niveis":
        return (
          <StepSelecionarNiveis
            classes={character.classes}
            originalLevels={originalLevels}
            classMatches={classMatches}
            addableClasses={addableClasses}
            onSetLevel={setLevel}
            onAddClass={addClass}
          />
        );
      case "pericias":
        return (
          <StepPericias
            skillProficiencies={character.skillProficiencies}
            skillExpertise={character.skillExpertise}
            onChangeSkills={(proficiencies, expertise) =>
              setCharacter((prev) => ({ ...prev, skillProficiencies: proficiencies, skillExpertise: expertise }))
            }
            toolProficiencies={character.toolProficiencies}
            onChangeTools={(tools) => setCharacter((prev) => ({ ...prev, toolProficiencies: tools }))}
            raceMatch={null}
            backgroundMatch={null}
            classMatches={newClassGrantsMatches}
            expertiseGrants={expertiseSlotsNow}
            appliers={appliers}
          />
        );
      case "pv": {
        const byClass = new Map();
        for (const entry of pendingHp) {
          if (!byClass.has(entry.classIndex)) byClass.set(entry.classIndex, []);
          byClass.get(entry.classIndex).push(entry);
        }
        return (
          <div className="wizard-step-pv">
            {[...byClass.entries()].map(([classIndex, entries]) => {
              const row = character.classes[classIndex];
              const rules = row?.rules || character.rulesMode;
              const classMatch =
                classesData.find((c) => c.name === entries[0].className && c.rules === rules) ??
                classesData.find((c) => c.name === entries[0].className);
              return (
                <div key={classIndex} className="levelup-hp-block">
                  <h4>{entries[0].className}</h4>
                  {entries.map(({ level }) => (
                    <HpRollPicker
                      key={level}
                      level={level}
                      hitDie={classMatch?.hitDie}
                      value={row?.hpRolls?.[level - 1]}
                      onChange={(mode) => setHpRoll(classIndex, level, mode)}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        );
      }
      case "melhorias":
        return (
          <StepMelhorias
            slots={improvementSlots}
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
            lockedKeys={lockedImprovementKeys}
          />
        );
      case "escolhas":
        return (
          <StepEscolhasDeClasse
            slots={choiceSlots}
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
            lockedCounts={lockedClassChoiceCounts}
          />
        );
      case "proficiencia":
        return (
          <StepProficienciaDeArma
            slots={weaponProficiencySlotsNow}
            weaponProficiencies={character.weaponProficiencies ?? []}
            onPick={setWeaponProficiencyChoice}
            onClear={clearWeaponProficiencyChoice}
            lockedCounts={lockedWeaponProficiencyCounts}
          />
        );
      case "maestria":
        return (
          <StepMaestriaDeArma
            slots={weaponMasterySlotsNow}
            weaponMasteryChoices={character.weaponMasteryChoices ?? []}
            proficientKeys={resolveFixedWeaponProficiency(character, classMatches, racesData)}
            onPick={setWeaponMasteryChoice}
            onClear={clearWeaponMasteryChoice}
            lockedCounts={lockedWeaponMasteryCounts}
          />
        );
      case "animalEnhancement":
        return (
          <StepAnimalEnhancement
            slots={animalEnhancementSlotsNow}
            animalEnhancementChoices={character.animalEnhancementChoices ?? []}
            reversedChoices={reversedAnimalEnhancementChoices(character)}
            optionalFeaturesData={optionalFeaturesData}
            onPick={setAnimalEnhancementChoice}
            onClear={clearAnimalEnhancementChoice}
            lockedKeys={lockedAnimalEnhancementKeys}
          />
        );
      case "subclasse": {
        const indexes = [...new Set([...eligibleSubclassRows.map(({ index }) => index), ...subclassGainRows.map(({ index }) => index)])].sort((x, y) => x - y);
        return (
          <div className="wizard-step-subclasse">
            {indexes.map((index) => {
              const row = character.classes[index];
              const pending = eligibleSubclassRows.some((entry) => entry.index === index);
              const blocks = subclassBlocks.filter((block) => block.classIndex === index);
              return (
                <div key={index} className="levelup-subclass-block">
                  <h4>{row.name} — subclasse</h4>
                  {pending ? (
                    <SubclassPicker
                      classData={classMatches[index]?.classData}
                      subclassesData={subclassesData}
                      level={row.level}
                      value={row.subclass}
                      selectedRules={row.subclassRules}
                      onPick={(item) => pickSubclass(index, item)}
                    />
                  ) : (
                    <p className="field-hint">Subclasse: {row.subclass} 🔒 (não muda depois de escolhida)</p>
                  )}
                  {blocks.length > 0 ? (
                    <SubclassGainsView blocks={blocks} />
                  ) : pending && row.subclass ? (
                    <p className="field-hint">A subclasse não concede nada nos níveis novos.</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        );
      }
      case "magias":
        return (
          <StepMagias
            character={character}
            raceMatch={raceMatch}
            classMatches={classMatches}
            spells={character.spells}
            onChangeSpells={(spells) => setCharacter((prev) => ({ ...prev, spells }))}
            browserOpen={spellBrowserOpen}
            onToggleBrowser={setSpellBrowserOpen}
          />
        );
      case "confirmacao":
        return <FoundrySheetView character={character} />;
      default:
        return null;
    }
  }

  return (
    <div className="wizard">
      <aside className="wizard-summary">
        <h3>Level-Up</h3>
        <dl className="wizard-summary-list">
          <div className="wizard-summary-row">
            <dt>Personagem</dt>
            <dd>{character.name || "—"}</dd>
          </div>
          <div className="wizard-summary-row">
            <dt>Classes</dt>
            <dd>
              {character.classes
                .filter((c) => c.name)
                .map((c) => `${c.name} ${c.level}`)
                .join(" / ") || "—"}
            </dd>
          </div>
          <div className="wizard-summary-row">
            <dt>PV</dt>
            <dd>{(character.hpAuto ?? true) ? computedHpMax : character.hp?.max ?? "—"}</dd>
          </div>
        </dl>
      </aside>
      <div className="wizard-main">
        <ol className="wizard-progress">
          {visibleSteps.map((s, index) => (
            <li key={s.key} className={index === stepIndex ? "wizard-progress-current" : index < stepIndex ? "wizard-progress-done" : ""}>
              <button type="button" onClick={() => goTo(index)} disabled={index > subclassLockIndex}>
                {s.label}
              </button>
            </li>
          ))}
        </ol>

        <h2>{step.title}</h2>
        <p className="wizard-blurb">{step.blurb}</p>
        {subclassMissing && step.key === "subclasse" && (
          <p className="field-hint field-hint-warn">Escolha a subclasse para continuar — ela é obrigatória neste nível e não muda depois.</p>
        )}

        <div className="wizard-step-body">{renderStepBody()}</div>

        <div className="wizard-nav">
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          <div className="wizard-nav-right">
            <button type="button" onClick={goBack} disabled={isFirst}>
              Voltar
            </button>
            <button type="button" onClick={goNext} disabled={stepIndex >= subclassLockIndex}>
              {isLast ? "Concluir Level-Up" : "Próximo"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
