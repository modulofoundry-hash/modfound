import { useState } from "react";
import { spentOf, spendFeatureUse, refundFeatureUse } from "../schema/featureUses";
import { InfoTooltip } from "./InfoTooltip";
import { rollFormula } from "../utils/rollDice";

function newChargeId() {
  return `charge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Botão de rolar dentro do tooltip de descrição -- só existe quando
// `item.roll` foi reconhecido (schema/featureRollFormula.js); fica no próprio
// `footer` do InfoTooltip, então precisa do próprio estado (não dá pra usar
// `useState` direto dentro do `.map()` de ChargesBox).
function FeatureRollButton({ roll }) {
  const [result, setResult] = useState(null);
  return (
    <span className="foundry-charges-roll">
      <button type="button" className="foundry-item-attack" onClick={() => setResult(rollFormula(roll.formula))}>
        🎲 Rolar {roll.label}
      </button>
      {result && (
        <span className="foundry-charges-roll-result">
          {roll.formula}: {result.rolls.join(" + ")} = <strong>{result.total}</strong>
        </span>
      )}
    </span>
  );
}

// Contadores da ficha: cargas que o JOGADOR cria à mão (ex: "Flechas",
// "Poções") + cargas detectadas AUTOMATICAMENTE em features de
// classe/subclasse/raça que têm `uses` no banco (Segundo Fôlego, Canalizar
// Divindade, Pontos de Ki... -- ver schema/featureUses.js, `autoItems`). Só
// aparece no modo de visualização (FoundrySheetView.jsx decide isso). Grava
// direto via `onSave`, mesmo padrão de PV/Death Saves -- não precisa entrar
// no modo "Editar" pra marcar uma carga gasta.
export function ChargesBox({ charges, autoItems = [], featureUses, onSave }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [max, setMax] = useState("1");
  const [recoverOn, setRecoverOn] = useState("long");

  function adjust(id, delta) {
    const next = (charges ?? []).map((c) =>
      c.id === id ? { ...c, current: Math.max(0, Math.min(c.max, c.current + delta)) } : c,
    );
    onSave({ charges: next });
  }

  function remove(id) {
    onSave({ charges: (charges ?? []).filter((c) => c.id !== id) });
  }

  function spendAuto(item) {
    onSave({ featureUses: spendFeatureUse(featureUses, item) });
  }

  function refundAuto(item) {
    onSave({ featureUses: refundFeatureUse(featureUses, item) });
  }

  function closeModal() {
    setModalOpen(false);
    setName("");
    setMax("1");
    setRecoverOn("long");
  }

  function addCharge() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const maxValue = Math.max(1, Number(max) || 1);
    const next = [...(charges ?? []), { id: newChargeId(), name: trimmed, max: maxValue, current: maxValue, recoverOn }];
    onSave({ charges: next });
    closeModal();
  }

  return (
    <div className="foundry-box">
      <div className="foundry-box-header-row">
        <h4>Cargas</h4>
        <button type="button" className="foundry-charges-add" onClick={() => setModalOpen(true)} title="Adicionar contador">
          +
        </button>
      </div>
      {(charges ?? []).length === 0 && autoItems.length === 0 ? (
        <p className="foundry-sheet-empty">Nenhuma carga.</p>
      ) : (
        <ul className="foundry-charges-list">
          {autoItems.map((item) => {
            const spent = spentOf(featureUses, item);
            const remaining = item.unlimited ? Infinity : Math.max(0, item.max - spent);
            return (
              <li key={item.key}>
                <span className="foundry-item-name">
                  {item.name}{" "}
                  {item.description && (
                    <InfoTooltip text={item.description} html footer={item.roll && <FeatureRollButton roll={item.roll} />} />
                  )}
                  <span className="foundry-charges-source">{item.sourceLabel}</span>
                </span>
                <span className="foundry-charges-count">{item.unlimited ? "∞" : `${remaining}/${item.max}`}</span>
                {!item.unlimited && (
                  <span className="foundry-charges-buttons">
                    <button type="button" onClick={() => spendAuto(item)} disabled={remaining <= 0} title="Gastar 1">
                      −
                    </button>
                    <button type="button" onClick={() => refundAuto(item)} disabled={remaining >= item.max} title="Devolver 1">
                      +
                    </button>
                  </span>
                )}
              </li>
            );
          })}
          {(charges ?? []).map((c) => (
            <li key={c.id}>
              <span className="foundry-item-name">{c.name}</span>
              <span className="foundry-charges-count">
                {c.current}/{c.max}
              </span>
              <span className="foundry-charges-buttons">
                <button type="button" onClick={() => adjust(c.id, -1)} disabled={c.current <= 0} title="Gastar 1">
                  −
                </button>
                <button type="button" onClick={() => adjust(c.id, 1)} disabled={c.current >= c.max} title="Devolver 1">
                  +
                </button>
                <button type="button" className="foundry-charges-remove" onClick={() => remove(c.id)} title="Remover contador">
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {modalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div className="modal-panel" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3>Nova Carga</h3>
              <button type="button" onClick={closeModal}>
                Fechar
              </button>
            </div>
            <div className="foundry-charges-modal-body">
              <label>
                Nome
                <input
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="ex: Flechas"
                />
              </label>
              <label>
                Quantidade
                <input type="number" min="1" value={max} onChange={(event) => setMax(event.target.value)} />
              </label>
              <div className="foundry-toggle-group" role="group" aria-label="Recupera com">
                {[
                  ["short", "Descanso Curto"],
                  ["long", "Descanso Longo"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={recoverOn === value ? "is-active" : ""}
                    onClick={() => setRecoverOn(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="field-hint">Descanso Curto recupera em qualquer descanso; Descanso Longo só no longo.</p>
              <button type="button" className="foundry-sheet-save" onClick={addCharge} disabled={!name.trim()}>
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
