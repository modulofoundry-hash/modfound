// Extrai uma fórmula de rolagem SIMPLES (NdM, opcionalmente + nível de uma
// classe ou modificador de atributo) de dentro da descrição em HTML de uma
// feature com cargas (Segundo Fôlego, etc.) -- diferente de magia
// (spellMechanics.js), features de classe/subclasse/raça não têm campo
// estruturado de fórmula no banco, só texto livre. Por isso: NUNCA inventa
// número -- só reconhece os padrões mais comuns de descrição real
// ("regain Hit Points equal to 1d10 + your fighter level" / "...1d10 plus
// your Fighter level" / "2d6 fire damage" sem bônus nenhum). Qualquer coisa
// fora desses padrões devolve `null` (sem botão de rolar), em vez de
// arriscar uma fórmula errada.
const ABILITY_WORDS = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
};

function htmlToPlainText(html) {
  return String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// `character` só precisa de `classes`/`abilities` -- mesmo formato de sempre.
export function extractFeatureRollFormula(description, character) {
  const text = htmlToPlainText(description);
  const diceMatch = text.match(/(\d+)d(\d+)/i);
  if (!diceMatch) return null;
  const dice = `${diceMatch[1]}d${diceMatch[2]}`;

  const rest = text.slice(diceMatch.index + diceMatch[0].length);
  const bonusMatch = rest.match(/^\s*(?:\+|plus)\s*(?:your\s+)?([a-z]+)\s+(level|modifier)\b/i);
  if (!bonusMatch) return { formula: dice, label: dice };

  const word = bonusMatch[1].toLowerCase();
  if (bonusMatch[2].toLowerCase() === "level") {
    const row = (character?.classes ?? []).find((r) => (r.name ?? "").toLowerCase() === word);
    if (!row) return { formula: dice, label: dice };
    const level = Number(row.level) || 0;
    return { formula: `${dice}+${level}`, label: `${dice} + nível (${level})` };
  }

  const ability = ABILITY_WORDS[word];
  if (!ability) return { formula: dice, label: dice };
  const mod = Math.floor(((character?.abilities?.[ability] ?? 10) - 10) / 2);
  return { formula: `${dice}${mod >= 0 ? "+" : ""}${mod}`, label: `${dice} ${mod >= 0 ? "+" : ""}${mod}` };
}
