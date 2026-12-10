import { spellSlotsForCharacter } from "../schema/restMechanics";

// Espaços de Magia (normais + Pacto, se houver) -- só aparece quando o
// personagem tem algum (`spellSlotsForCharacter` devolve tudo vazio senão).
// Pips clicáveis: clicar preenche "gasto" até ali; clicar o último pip já
// gasto de novo devolve 1. Grava direto via `onSave`, mesmo padrão de PV.
export function SpellSlotsBox({ character, classMatches, onSave }) {
  const { circles, pact } = spellSlotsForCharacter(character, classMatches);
  if (!circles.length && !pact) return null;

  function toggle(isPact, level, used, i) {
    const next = i < used ? i : i + 1;
    if (isPact) {
      onSave({ pactSlotsUsed: next });
    } else {
      onSave({ spellSlotsUsed: { ...(character.spellSlotsUsed ?? {}), [level]: next } });
    }
  }

  function renderRow({ label, isPact, level, used, max }) {
    return (
      <li key={isPact ? "pact" : level}>
        <span className="foundry-item-name">{label}</span>
        <span className="foundry-slot-pips">
          {Array.from({ length: max }, (_, i) => (
            <button
              key={i}
              type="button"
              className={`foundry-slot-pip${i < used ? " is-used" : ""}`}
              onClick={() => toggle(isPact, level, used, i)}
              title={i < used ? "Marcar como disponível" : "Marcar como gasto"}
            />
          ))}
        </span>
      </li>
    );
  }

  return (
    <div className="foundry-box">
      <div className="foundry-box-header-row">
        <h4>Espaços de Magia</h4>
      </div>
      <ul className="foundry-item-list foundry-slot-list">
        {circles.map((c) =>
          renderRow({
            label: `Círculo ${c.level}`,
            isPact: false,
            level: c.level,
            used: character.spellSlotsUsed?.[c.level] ?? 0,
            max: c.max,
          }),
        )}
        {pact &&
          renderRow({
            label: `Pacto (Círculo ${pact.level})`,
            isPact: true,
            used: character.pactSlotsUsed ?? 0,
            max: pact.max,
          })}
      </ul>
    </div>
  );
}
