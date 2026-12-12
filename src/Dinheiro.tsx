import { useState } from "react";
import { supabase } from "./supabase";

type JogadorBasico = {
  id: string;
  player_name: string;
  is_master: boolean;
  gold?: number;
};

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: dar ou tirar dinheiro de cada player             */
/* ------------------------------------------------------------------ */
export function PainelDinheiroMestre({
  roomId,
  jogadores,
  aoMudar
}: {
  roomId: string;
  jogadores: JogadorBasico[];
  aoMudar: () => void;
}) {
  const [playerId, setPlayerId] = useState("");
  const [valor, setValor] = useState("");
  const [enviando, setEnviando] = useState(false);

  const players = jogadores.filter((j) => !j.is_master);

  async function mexerNoDinheiro(sinal: 1 | -1) {
    const quantia = Number(valor);

    if (!playerId) {
      alert("Escolha um jogador.");
      return;
    }

    if (!Number.isInteger(quantia) || quantia < 1 || quantia > 1000000) {
      alert("Digite um valor inteiro entre 1 e 1000000.");
      return;
    }

    setEnviando(true);

    const { error } = await supabase.rpc("rpg_give_gold", {
      p_room_id: roomId,
      p_player_id: playerId,
      p_amount: quantia * sinal
    });

    if (error) {
      alert("Erro ao mexer no dinheiro: " + error.message);
    } else {
      setValor("");
      aoMudar();
    }

    setEnviando(false);
  }

  return (
    <div>
      <h4>💰 Dinheiro dos jogadores</h4>

      {players.length === 0 && (
        <div className="empty">Nenhum jogador na sala ainda.</div>
      )}

      {players.map((j) => (
        <div key={j.id} className="row">
          <span>🎮 {j.player_name}</span>
          <span className="muted">💰 {j.gold ?? 0}</span>
        </div>
      ))}

      {players.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <label className="field">
            Jogador
            <select
              className="input"
              value={playerId}
              onChange={(e) => setPlayerId(e.target.value)}
            >
              <option value="">Escolha...</option>
              {players.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.player_name} (💰 {j.gold ?? 0})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Valor
            <input
              type="number"
              min="1"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="Ex: 50"
            />
          </label>

          <button
            className="btn btn-primary btn-sm"
            disabled={enviando}
            onClick={() => mexerNoDinheiro(1)}
          >
            ➕ Dar dinheiro
          </button>

          <button
            className="btn btn-danger btn-sm"
            disabled={enviando}
            onClick={() => mexerNoDinheiro(-1)}
          >
            ➖ Tirar dinheiro
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* DINHEIRO DENTRO DO BAÚ: o mestre define, o player pega             */
/* ------------------------------------------------------------------ */
export function DinheiroDoBau({
  bau,
  roomId,
  playerId,
  souMestre,
  aoMudar,
  aoPegou
}: {
  bau: any;
  roomId: string;
  playerId: string;
  souMestre: boolean;
  aoMudar: () => void;
  aoPegou: () => void;
}) {
  const dinheiro = Number(bau?.gold) || 0;
  const [valor, setValor] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function definirDinheiro() {
    const quantia = Number(valor);

    if (!Number.isInteger(quantia) || quantia < 0 || quantia > 1000000) {
      alert("Digite um valor inteiro entre 0 e 1000000.");
      return;
    }

    setEnviando(true);

    const { error } = await supabase.rpc("rpg_set_chest_gold", {
      p_room_id: roomId,
      p_chest_id: bau.id,
      p_amount: quantia
    });

    if (error) {
      alert("Erro ao definir dinheiro do baú: " + error.message);
    } else {
      setValor("");
      aoMudar();
    }

    setEnviando(false);
  }

  async function pegarDinheiro() {
    setEnviando(true);

    const { data, error } = await supabase.rpc("rpg_take_chest_gold", {
      p_room_id: roomId,
      p_chest_id: bau.id,
      p_player_id: playerId
    });

    if (error) {
      alert("Erro ao pegar dinheiro: " + error.message);
    } else {
      const pegou = (data as any)?.taken ?? dinheiro;
      alert(`Você pegou 💰 ${pegou}!`);
      aoMudar();
      aoPegou();
    }

    setEnviando(false);
  }

  // jogador não vê a linha se o baú não tem dinheiro
  if (!souMestre && dinheiro <= 0) return null;

  return (
    <div className="sheet-block" style={{ marginBottom: 10 }}>
      <strong>💰 Dinheiro no baú: {dinheiro}</strong>

      {!souMestre && dinheiro > 0 && (
        <div style={{ marginTop: 8 }}>
          <button
            className="btn btn-primary btn-sm"
            disabled={enviando}
            onClick={pegarDinheiro}
          >
            Pegar dinheiro
          </button>
        </div>
      )}

      {souMestre && (
        <div style={{ marginTop: 8 }}>
          <label className="field">
            Colocar dinheiro no baú (define o valor total, 0 esvazia)
            <input
              type="number"
              min="0"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="Ex: 100"
            />
          </label>

          <button
            className="btn btn-sm"
            disabled={enviando}
            onClick={definirDinheiro}
          >
            Salvar valor
          </button>
        </div>
      )}
    </div>
  );
}
