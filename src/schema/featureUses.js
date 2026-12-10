// Features de classe/subclasse/raça com cargas PRÓPRIAS (Segundo Fôlego,
// Canalizar Divindade, Pontos de Ki, Fôlego de dragonato...), detectadas
// automaticamente a partir do campo `uses` que já vem no banco de conteúdo
// (classes.json/subclasses.json/races.json) -- MESMO formato/lógica já
// testada no app (`characterFeatures.js`/`featureUsesMath.js`), portada aqui
// pro site. O gasto fica em `character.featureUses` ({chave: quantidade
// gasta}), separado de `character.charges` (cargas que o jogador cria à mão
// em ChargesBox.jsx).
import { proficiencyBonus } from "./spellMechanics";
import { extractFeatureRollFormula } from "./featureRollFormula";
import { featName, featRules } from "./character";
import featsData from "../data/content/feats.json";

// Máximo >= isso = "ilimitado" (ex: Barbarian/Druid 2014 no nível 20): mostra
// ∞ e não gasta.
export const UNLIMITED_FROM = 999;
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

function abilityMod(score) {
  return Math.floor(((score ?? 10) - 10) / 2);
}

function slug(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// "Extra Attack (2)" / "Indomitable (two uses)" -> "extra attack": entradas
// de melhoria da mesma feature em níveis diferentes.
function baseName(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Avalia `uses.max` sem `eval`. Variáveis: @prof/@attributes.prof,
// @abilities.<abv>.mod, @details.level (nível total), @classes.<id>.levels,
// @scale.<id>.<id> (tabela em `uses.scales`).
function evaluateUses(uses, ctx) {
  if (!uses) return null;
  if (typeof uses.max === "number") return uses.max;
  let expr = uses.max;
  expr = expr.replace(/@scale\.[\w-]+\.[\w-]+/g, (token) => {
    const table = uses.scales?.[token];
    if (!table) return "NaN";
    let value = 0;
    for (const [from, v] of table) if (ctx.level >= from) value = v;
    return String(value);
  });
  expr = expr.replace(/@abilities\.(\w+)\.mod/g, (_m, abv) => String(ctx.mods?.[abv] ?? 0));
  expr = expr.replace(/@attributes\.prof|@prof/g, String(ctx.prof ?? 0));
  expr = expr.replace(/@details\.level/g, String(ctx.totalLevel ?? ctx.level ?? 0));
  expr = expr.replace(/@classes\.([\w-]+)\.levels/g, (_m, id) => String(ctx.classLevels?.[id] ?? 0));
  return evalArithmetic(expr);
}

// Parser recursivo: + - * / ( ) max() min() floor() ceil() e números. NaN se algo não bater.
function evalArithmetic(text) {
  let i = 0;
  const s = text.replace(/\s+/g, "");
  const peek = () => s[i];
  function number() {
    const m = /^\d+(\.\d+)?|^NaN/.exec(s.slice(i));
    if (!m) throw new Error("num");
    i += m[0].length;
    return m[0] === "NaN" ? NaN : Number(m[0]);
  }
  function factor() {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") throw new Error(")");
      i++;
      return v;
    }
    if (peek() === "-") {
      i++;
      return -factor();
    }
    const fn = /^(max|min|floor|ceil)\(/.exec(s.slice(i));
    if (fn) {
      i += fn[0].length;
      const args = [expr()];
      while (peek() === ",") {
        i++;
        args.push(expr());
      }
      if (peek() !== ")") throw new Error(")");
      i++;
      return Math[fn[1]](...args);
    }
    return number();
  }
  function term() {
    let v = factor();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = factor();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  try {
    const v = expr();
    return i === s.length ? v : NaN;
  } catch {
    return NaN;
  }
}

// Contexto do cálculo do máximo (prof/mods/níveis por classe).
function buildContext(character, classMatches, totalLevel) {
  const mods = Object.fromEntries(ABILITIES.map((a) => [a, abilityMod(character.abilities?.[a])]));
  const classLevels = {};
  (character.classes ?? []).forEach((row, index) => {
    if (!row.name) return;
    const level = Number(row.level) || 0;
    classLevels[slug(row.name)] = level;
    const identifier = classMatches?.[index]?.classData?.identifier;
    if (identifier) classLevels[identifier] = level;
  });
  return { totalLevel, prof: proficiencyBonus(totalLevel), mods, classLevels };
}

function resolveMax(uses, ctx, entityLevel) {
  const value = evaluateUses(uses, { ...ctx, level: entityLevel });
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

// Lista as features do personagem (classe/subclasse/raça) que têm `uses`,
// já com `max`/`unlimited` resolvidos. Cada item:
// { key, name, sourceLabel, entityLevel, uses, max, unlimited }
export function buildChargedFeatureList({ character, raceMatch, classMatches, totalLevel }) {
  const ctx = buildContext(character, classMatches, totalLevel);
  const items = [];
  const push = (base) => {
    // "Paladin Subclass"/"Subclass Feature": só marcam o nível em que a subclasse entra, sem cargas.
    if (/^(.+ )?subclass( feature)?$/i.test(base.name)) return;
    if (!base.uses) return;
    const max = resolveMax(base.uses, ctx, base.entityLevel);
    const roll = extractFeatureRollFormula(base.description, character);
    items.push({ ...base, max, unlimited: max >= UNLIMITED_FROM, roll });
  };

  (character.classes ?? []).forEach((row, index) => {
    if (!row.name) return;
    const classLevel = Number(row.level) || 0;
    const { classData, subclassData } = classMatches?.[index] ?? {};
    for (const f of classData?.features ?? []) {
      if ((f.level ?? 0) > classLevel) continue;
      push({
        key: `class:${row.name}:${f.name}:${f.level}`,
        entity: `class:${row.name}`,
        name: f.name,
        description: f.description ?? "",
        level: f.level ?? 0,
        entityLevel: classLevel,
        sourceLabel: `${row.name} · nível ${f.level}`,
        uses: f.uses,
      });
    }
    for (const f of subclassData?.features ?? []) {
      if ((f.level ?? 0) > classLevel) continue;
      const subName = subclassData?.name ?? row.subclass;
      push({
        key: `sub:${subName}:${f.name}:${f.level}`,
        entity: `sub:${subName}`,
        name: f.name,
        description: f.description ?? "",
        level: f.level ?? 0,
        entityLevel: classLevel,
        sourceLabel: `${subName} (${row.name}) · nível ${f.level}`,
        uses: f.uses,
      });
    }
  });

  for (const t of raceMatch?.traits ?? []) {
    push({
      key: `race:${raceMatch.name}:${t.name}`,
      entity: `race:${raceMatch.name}`,
      name: t.name,
      description: t.description ?? "",
      level: 0,
      entityLevel: totalLevel,
      sourceLabel: `Raça: ${raceMatch.name}`,
      uses: t.uses,
    });
  }

  // Talentos com cargas próprias (ex: Lucky/Pontos de Sorte) -- `character.feats`
  // só guarda {name, rules} (ou nome solto, formato antigo), batido contra
  // feats.json pelo mesmo critério já usado em resolveCharacterResistances/
  // resolveArmorProficiencies (character.js): rules+nome primeiro, nome solto
  // como fallback.
  for (const entry of character.feats ?? []) {
    const name = featName(entry);
    const rules = featRules(entry);
    const found =
      (rules && featsData.find((f) => f.name === name && f.rules === rules)) ||
      featsData.find((f) => f.name === name);
    if (!found) continue;
    push({
      key: `feat:${name}`,
      entity: `feat:${name}`,
      name,
      description: found.description ?? "",
      level: 0,
      entityLevel: totalLevel,
      sourceLabel: "Talento",
      uses: found.uses,
    });
  }
  return dedupeUpgrades(items);
}

// Uma feature que "melhora" em níveis seguintes reaparece com o mesmo nome
// dentro da MESMA entidade (classe/subclasse/raça) -- ex: os 4 "Mystic
// Arcanum (Nº level)" do Warlock 2014, cada um com a sua. Fica só uma por
// grupo igual, exceto quando cada entrada tem cargas próprias (aí ficam
// todas, mesmo critério do app).
function dedupeUpgrades(items) {
  const groups = new Map();
  for (const item of items) {
    const key = `${item.entity}|${baseName(item.name)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const keep = new Set();
  for (const group of groups.values()) {
    if (group.length === 1) {
      keep.add(group[0]);
      continue;
    }
    group.forEach((g) => keep.add(g));
  }
  return items.filter((item) => keep.has(item));
}

export function spentOf(featureUses, item) {
  return Math.max(0, Number(featureUses?.[item.key]) || 0);
}

export function remainingOf(featureUses, item) {
  if (item.unlimited) return Infinity;
  return Math.max(0, item.max - spentOf(featureUses, item));
}

// Gasta 1 carga. Não faz nada se já não há carga disponível.
export function spendFeatureUse(featureUses, item) {
  if (item.unlimited) return featureUses ?? {};
  if (remainingOf(featureUses, item) <= 0) return featureUses ?? {};
  return { ...(featureUses ?? {}), [item.key]: spentOf(featureUses, item) + 1 };
}

// Devolve 1 carga gasta.
export function refundFeatureUse(featureUses, item) {
  const spent = spentOf(featureUses, item);
  if (item.unlimited || !spent) return featureUses ?? {};
  const next = { ...(featureUses ?? {}) };
  if (spent - 1 > 0) next[item.key] = spent - 1;
  else delete next[item.key];
  return next;
}

// Recarga por descanso ("sr" curto, "lr" longo) -- descanso longo também
// vale como curto pra quem só recarrega no curto (Ki, Segundo Fôlego...).
// `srFrom` = o descanso curto só recarrega a partir de um nível (ex: traço
// racial que melhora).
export function recoverFeatureUses(featureUses, items, period) {
  const next = { ...(featureUses ?? {}) };
  for (const item of items) {
    const spent = spentOf(next, item);
    if (!spent) continue;
    const rec = item.uses?.recovery ?? {};
    const srApplies = rec.sr !== undefined && (rec.srFrom == null || item.entityLevel >= rec.srFrom);
    const rule = period === "lr" ? rec.lr ?? (srApplies ? rec.sr : undefined) : srApplies ? rec.sr : undefined;
    if (rule === undefined) continue;
    const remaining = rule === "all" ? 0 : Math.max(0, spent - Number(rule));
    if (remaining > 0) next[item.key] = remaining;
    else delete next[item.key];
  }
  return next;
}
