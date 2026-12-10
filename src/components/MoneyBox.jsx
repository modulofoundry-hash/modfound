import { useState } from "react";

const STANDARD_COINS = [
  { key: "pp", label: "PP" },
  { key: "gp", label: "GP" },
  { key: "ep", label: "EP" },
  { key: "sp", label: "SP" },
  { key: "cp", label: "CP" },
];

function newCoinId() {
  return `coin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Seção "Monetária" -- só no modo de visualização (pedido do usuário,
// dez/2026): reaproveita os MESMOS 5 campos já usados na aba Inventário
// (`character.currency`, pp/gp/ep/sp/cp -- nenhum dado duplicado), só que
// clicáveis aqui sem precisar entrar em "Editar ficha". Clique numa moeda
// abre uma janela com um campo de quantidade + botões "+"/"−" que somam ou
// subtraem do valor atual, mesmo padrão de "Ajustar PV" (fecha a janela ao
// aplicar). O "+" da linha cria uma moeda CUSTOM (nome livre), guardada à
// parte em `character.customCurrency` -- essas são removíveis (não fazem
// sentido fixas feito PP/GP/etc.).
export function MoneyBox({ currency, customCurrency, onSave }) {
  const [adjusting, setAdjusting] = useState(null); // {kind: "standard"|"custom", key, label, value}
  const [adjustAmount, setAdjustAmount] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newValue, setNewValue] = useState("0");

  function openAdjust(kind, key, label, value) {
    setAdjusting({ kind, key, label, value });
    setAdjustAmount("");
  }

  function applyDelta(sign) {
    const amount = Math.max(0, Number(adjustAmount) || 0);
    setAdjusting(null);
    if (!amount) return;
    const delta = sign * amount;
    if (adjusting.kind === "standard") {
      const cur = currency ?? {};
      onSave({ currency: { ...cur, [adjusting.key]: Math.max(0, (cur[adjusting.key] ?? 0) + delta) } });
    } else {
      const next = (customCurrency ?? []).map((c) =>
        c.id === adjusting.key ? { ...c, value: Math.max(0, c.value + delta) } : c,
      );
      onSave({ customCurrency: next });
    }
  }

  function removeCustom() {
    onSave({ customCurrency: (customCurrency ?? []).filter((c) => c.id !== adjusting.key) });
    setAdjusting(null);
  }

  function addCustomCoin() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const value = Math.max(0, Number(newValue) || 0);
    onSave({ customCurrency: [...(customCurrency ?? []), { id: newCoinId(), name: trimmed, value }] });
    setAddModalOpen(false);
    setNewName("");
    setNewValue("0");
  }

  return (
    <div className="foundry-box foundry-money-box">
      <div className="foundry-box-header-row">
        <h4>Monetária</h4>
        <button type="button" className="foundry-charges-add" onClick={() => setAddModalOpen(true)} title="Adicionar moeda custom">
          +
        </button>
      </div>
      <div className="foundry-currency-row">
        {STANDARD_COINS.map((c) => (
          <button
            key={c.key}
            type="button"
            className="foundry-currency-chip foundry-currency-clickable"
            onClick={() => openAdjust("standard", c.key, c.label, currency?.[c.key] ?? 0)}
          >
            <span className="foundry-currency-label">{c.label}</span>
            <span className="foundry-currency-value">{currency?.[c.key] ?? 0}</span>
          </button>
        ))}
        {(customCurrency ?? []).map((c) => (
          <button
            key={c.id}
            type="button"
            className="foundry-currency-chip foundry-currency-clickable"
            onClick={() => openAdjust("custom", c.id, c.name, c.value)}
          >
            <span className="foundry-currency-label">{c.name}</span>
            <span className="foundry-currency-value">{c.value}</span>
          </button>
        ))}
      </div>

      {adjusting && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAdjusting(null);
          }}
        >
          <div className="modal-panel" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3>{adjusting.label}</h3>
              <button type="button" onClick={() => setAdjusting(null)}>
                Fechar
              </button>
            </div>
            <p className="hp-adjust-modal-hint">Valor atual: {adjusting.value}.</p>
            <div className="hp-adjust-modal-row">
              <input
                type="number"
                autoFocus
                min="0"
                value={adjustAmount}
                placeholder="quantidade"
                onChange={(event) => setAdjustAmount(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyDelta(1);
                }}
              />
              <button type="button" onClick={() => applyDelta(1)}>
                +
              </button>
              <button type="button" onClick={() => applyDelta(-1)}>
                −
              </button>
            </div>
            {adjusting.kind === "custom" && (
              <button type="button" className="foundry-charges-remove foundry-money-remove" onClick={removeCustom}>
                Remover moeda
              </button>
            )}
          </div>
        </div>
      )}

      {addModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAddModalOpen(false);
          }}
        >
          <div className="modal-panel" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3>Nova Moeda</h3>
              <button type="button" onClick={() => setAddModalOpen(false)}>
                Fechar
              </button>
            </div>
            <div className="foundry-charges-modal-body">
              <label>
                Nome
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="ex: Fichas de Cassino"
                />
              </label>
              <label>
                Quantidade inicial
                <input type="number" min="0" value={newValue} onChange={(event) => setNewValue(event.target.value)} />
              </label>
              <button type="button" className="foundry-sheet-save" onClick={addCustomCoin} disabled={!newName.trim()}>
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
