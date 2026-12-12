import { useState } from "react";
import { supabase } from "./supabase";

export type Lugar = {
  id: string;
  room_id: string;
  name: string;
  position_x: number;
  position_y: number;
  font_size: number;
  color: string;
};

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: nomes de lugares escritos direto no mapa          */
/* ------------------------------------------------------------------ */

export function PainelLugaresMestre({
  roomId,
  lugares,
  centroVisivel,
  aoMudar,
  aoMover
}: {
  roomId: string;
  lugares: Lugar[];
  // devolve o ponto do mapa que está no centro da tela do mestre
  centroVisivel: () => { x: number; y: number };
  aoMudar: () => void | Promise<void>;
  aoMover: (id: string) => void;
}) {
  const [nome, setNome] = useState("");
  const [tamanho, setTamanho] = useState("28");
  const [cor, setCor] = useState("#ffffff");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function limpar() {
    setEditandoId(null);
    setNome("");
    setTamanho("28");
    setCor("#ffffff");
  }

  function prepararEdicao(lugar: Lugar) {
    setEditandoId(lugar.id);
    setNome(lugar.name);
    setTamanho(String(lugar.font_size));
    setCor(lugar.color || "#ffffff");
  }

  async function salvar() {
    if (!nome.trim()) {
      alert("Digite o nome do lugar.");
      return;
    }

    const tam = Number(tamanho);

    if (!Number.isInteger(tam) || tam < 10 || tam > 120) {
      alert("O tamanho da letra deve ser um número inteiro entre 10 e 120.");
      return;
    }

    setSalvando(true);

    const dados = {
      name: nome.trim(),
      font_size: tam,
      color: cor
    };

    let erro: string | null = null;

    if (editandoId) {
      const { data, error } = await supabase
        .from("rpg_places")
        .update(dados)
        .eq("id", editandoId)
        .eq("room_id", roomId)
        .select();

      if (error) erro = error.message;
      else if (!data || data.length === 0) erro = "O banco não gravou a mudança.";
    } else {
      // o texto nasce no meio da parte do mapa que você está vendo
      const centro = centroVisivel();

      const { error } = await supabase.from("rpg_places").insert({
        ...dados,
        room_id: roomId,
        position_x: centro.x,
        position_y: centro.y
      });

      if (error) erro = error.message;
    }

    if (erro) {
      alert("Erro ao salvar o lugar: " + erro);
    } else {
      limpar();
      await aoMudar();
    }

    setSalvando(false);
  }

  async function excluir(lugar: Lugar) {
    if (!window.confirm('Apagar o texto "' + lugar.name + '" do mapa?')) return;

    const { error } = await supabase
      .from("rpg_places")
      .delete()
      .eq("id", lugar.id)
      .eq("room_id", roomId);

    if (error) alert("Erro ao apagar: " + error.message);

    if (editandoId === lugar.id) limpar();

    await aoMudar();
  }

  return (
    <div>
      <h4>📍 Nomes de lugares</h4>
      <p className="muted">
        Escreva o nome de um lugar (cidade, taverna, floresta...) e ele fica fixo no mapa para
        todos lerem. Só você, criador da sala, consegue criar, mover e apagar.
      </p>

      <div className="npc-card">
        <strong>{editandoId ? "Editar texto" : "Novo texto no mapa"}</strong>

        <label className="field">
          Nome do lugar
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Vila de Pedraverde"
          />
        </label>

        <label className="field">
          Tamanho da letra (10 a 120)
          <input
            type="number"
            min="10"
            max="120"
            value={tamanho}
            onChange={(e) => setTamanho(e.target.value)}
          />
        </label>

        <label className="field">
          Cor da letra
          <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} />
        </label>

        <div
          style={{
            marginBottom: 12,
            padding: "8px 10px",
            borderRadius: 10,
            background: "rgba(0,0,0,0.55)",
            overflow: "hidden",
            whiteSpace: "nowrap"
          }}
        >
          <span
            style={{
              fontSize: Math.min(Math.max(Number(tamanho) || 28, 10), 48),
              color: cor,
              fontWeight: 700,
              textShadow: "0 2px 6px rgba(0,0,0,0.9)"
            }}
          >
            {nome.trim() || "Prévia do texto"}
          </span>
        </div>

        <button className="btn btn-primary btn-sm" disabled={salvando} onClick={salvar}>
          {salvando ? "Salvando..." : editandoId ? "Salvar edição" : "Colocar no mapa"}
        </button>

        {editandoId && (
          <button className="btn btn-sm" onClick={limpar}>
            Cancelar edição
          </button>
        )}

        {!editandoId && (
          <p className="muted" style={{ marginTop: 8 }}>
            O texto aparece no centro da parte do mapa que você está vendo. Depois use
            "Mover" para colocar no lugar exato.
          </p>
        )}
      </div>

      <strong>Textos no mapa</strong>

      {lugares.length === 0 && <div className="empty">Nenhum texto colocado ainda.</div>}

      {lugares.map((lugar) => (
        <div key={lugar.id} className="npc-card">
          <strong style={{ color: lugar.color }}>{lugar.name}</strong>
          <p className="muted" style={{ margin: "4px 0 8px" }}>
            Letra {lugar.font_size}
          </p>

          <button className="btn btn-sm" onClick={() => prepararEdicao(lugar)}>
            Editar
          </button>

          <button className="btn btn-sm" onClick={() => aoMover(lugar.id)}>
            Mover
          </button>

          <button className="btn btn-sm btn-danger" onClick={() => excluir(lugar)}>
            Apagar
          </button>
        </div>
      ))}
    </div>
  );
}
