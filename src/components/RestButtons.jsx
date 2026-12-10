import { useState } from "react";
import { rollHitDie } from "../schema/localRolls";
import { applyShortRest, applyLongRest, hitDiceForCharacter } from "../schema/restMechanics";

function abilityMod(score) {
  return Math.floor(((score ?? 10) - 10) / 2);
}

// Botões de Descanso Curto/Longo -- gravam direto via `onSave`, igual
// PV/Death Saves (funciona no modo de visualização, não precisa "Editar").
// Descanso Curto já recupera Magia de Pacto + cargas "curto" no clique, e
// abre um modal de Dados de Vida (rolar pra curar é OPCIONAL -- fechar o
// modal sem rolar nenhum é um descanso curto válido). Descanso Longo é uma
// ação só, sem modal.
export function RestButtons({ character, classMatches, raceMatch, onSave, hpMax }) {
  const [hitDiceModalOpen, setHitDiceModalOpen] = useState(false);
  const [lastRoll, setLastRoll] = useState(null);

  function shortRest() {
    onSave(applyShortRest(character, classMatches, raceMatch));
    setLastRoll(null);
    setHitDiceModalOpen(true);
  }

  function longRest() {
    onSave(applyLongRest(character, classMatches, hpMax, raceMatch));
  }

  function rollDie(d) {
    const conMod = abilityMod(character.abilities?.con);
    const roll = rollHitDie(d.hitDie, conMod);
    const nextValue = Math.min(hpMax, (character.hp?.value ?? 0) + roll.total);
    onSave({
      hp: { ...character.hp, value: nextValue },
      hitDiceSpent: { ...(character.hitDiceSpent ?? {}), [d.index]: d.spent + 1 },
    });
    setLastRoll({ name: d.name, ...roll });
  }

  const dice = hitDiceForCharacter(character, classMatches);

  return (
    <>
      <div className="foundry-toggle-group foundry-rest-buttons" role="group" aria-label="Descanso">
        <button type="button" onClick={shortRest}>
          Descanso Curto
        </button>
        <button type="button" onClick={longRest}>
          Descanso Longo
        </button>
      </div>

      {hitDiceModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setHitDiceModalOpen(false);
          }}
        >
          <div className="modal-panel" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3>Descanso Curto — Dados de Vida</h3>
              <button type="button" onClick={() => setHitDiceModalOpen(false)}>
                Fechar
              </button>
            </div>
            <p className="hp-adjust-modal-hint">
              Magia de Pacto e cargas de descanso curto já foram recuperadas. Role Dados de Vida pra curar, se quiser.
            </p>
            {dice.length === 0 ? (
              <p className="foundry-sheet-empty">Sem Dados de Vida.</p>
            ) : (
              <ul className="foundry-hitdice-list">
                {dice.map((d) => {
                  const available = d.max - d.spent;
                  return (
                    <li key={d.index}>
                      <span className="foundry-item-name">
                        {d.name} — {available}
                        {d.hitDie} disponíveis
                      </span>
                      <button type="button" disabled={available <= 0} onClick={() => rollDie(d)}>
                        Rolar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {lastRoll && (
              <p className="foundry-hitdice-result">
                {lastRoll.name}: {lastRoll.formula} = +{lastRoll.total} PV
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
