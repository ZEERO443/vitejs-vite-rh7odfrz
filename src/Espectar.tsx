import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { IconeItem, textoEfeito } from "./Itens";
import type { Item } from "./Itens";

type JogadorEspectar = {
  id: string;
  player_name: string;
  is_master: boolean;
  gold?: number;
  health: number;
  max_health: number;
  is_defeated: boolean;
  character_data: any;
};

type LinhaInventario = {
  quantidade: number;
  item: Item;
};

const STATUS_LISTA: { chave: string; nome: string; icone: string }[] = [
  { chave: "forca", nome: "Força", icone: "💪" },
  { chave: "velocidade", nome: "Velocidade", icone: "⚡" },
  { chave: "pontaria", nome: "Pontaria", icone: "🎯" },
  { chave: "inteligencia", nome: "Inteligência", icone: "🧠" }
];

// no máximo uma casa decimal, sem ".0" sobrando
function numero(n: number | string | null | undefined) {
  return String(Math.round((Number(n) || 0) * 10) / 10);
}

/* ------------------------------------------------------------------ */
/* INVENTÁRIO DE UM JOGADOR (atualiza sozinho enquanto está aberto)    */
/* ------------------------------------------------------------------ */
function InventarioDoJogador({
  roomId,
  jogadorId
}: {
  roomId: string;
  jogadorId: string;
}) {
  const [linhas, setLinhas] = useState<LinhaInventario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  async function carregar() {
    const { data, error } = await supabase.rpc("rpg_master_player_inventory", {
      p_room_id: roomId,
      p_player_id: jogadorId
    });

    if (error) {
      setErro(error.message);
      setCarregando(false);
      return;
    }

    const convertidas: LinhaInventario[] = ((data as any[]) || [])
      .filter((linha) => linha && linha.item)
      .map((linha) => ({
        quantidade: Number(linha.quantity ?? linha.qty ?? linha.amount ?? 1) || 1,
        item: linha.item as Item
      }));

    setErro("");
    setLinhas(convertidas);
    setCarregando(false);
  }

  useEffect(() => {
    setCarregando(true);
    carregar();

    const intervalo = setInterval(carregar, 3000);
    return () => clearInterval(intervalo);
  }, [jogadorId]);

  if (carregando) return <p className="muted">Abrindo inventário...</p>;

  if (erro) {
    return (
      <p style={{ color: "var(--danger, #e0566a)", fontSize: 12 }}>
        Não foi possível ver o inventário: {erro}
      </p>
    );
  }

  if (linhas.length === 0) {
    return <p className="muted">Inventário vazio.</p>;
  }

  return (
    <>
      {linhas.map((linha, index) => (
        <div key={index} className="row">
          <span>
            <IconeItem item={linha.item} tamanho={22} /> {linha.item.name}
            {linha.quantidade > 1 ? ` x${linha.quantidade}` : ""}
          </span>
          <span className="muted" style={{ fontSize: 11 }}>
            {textoEfeito(linha.item)}
          </span>
        </div>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: ver status, dinheiro e itens; teleportar          */
/* ------------------------------------------------------------------ */
export function PainelEspectarMestre({
  roomId,
  jogadores,
  aoTeleportar
}: {
  roomId: string;
  jogadores: JogadorEspectar[];
  aoTeleportar: (jogadorId: string) => void;
}) {
  const [aberto, setAberto] = useState<string | null>(null);

  const players = jogadores.filter((j) => !j.is_master);

  return (
    <div>
      <h4>🔎 Espectar jogadores</h4>
      <p className="muted">
        Veja a vida, o dinheiro, os status e os itens de cada jogador. Os números
        atualizam sozinhos.
      </p>

      {players.length === 0 && (
        <div className="empty">Nenhum jogador na sala ainda.</div>
      )}

      {players.map((j) => {
        const atributos = j.character_data?.attributes || {};
        const estaAberto = aberto === j.id;

        return (
          <div key={j.id} className="npc-card">
            <strong>
              🎮 {j.player_name}
              {j.is_defeated ? " ☠️" : ""}
            </strong>

            <p className="muted" style={{ margin: "4px 0 8px" }}>
              ❤️ {numero(j.health)}/{numero(j.max_health)} · 💰 {j.gold ?? 0}
            </p>

            <button
              className="btn btn-sm"
              onClick={() => setAberto(estaAberto ? null : j.id)}
            >
              {estaAberto ? "Fechar detalhes" : "Ver status e itens"}
            </button>

            <button className="btn btn-sm" onClick={() => aoTeleportar(j.id)}>
              🌀 Teleportar
            </button>

            {estaAberto && (
              <div className="master-section" style={{ marginTop: 10, paddingTop: 10 }}>
                <strong>📊 Status</strong>

                {STATUS_LISTA.map((st) => (
                  <div key={st.chave} className="row">
                    <span>
                      {st.icone} {st.nome}
                    </span>
                    <span className="muted">
                      {Number.isInteger(Number(atributos[st.chave]))
                        ? atributos[st.chave]
                        : "—"}
                    </span>
                  </div>
                ))}

                <div style={{ marginTop: 10 }}>
                  <strong>🎒 Itens</strong>
                  <InventarioDoJogador roomId={roomId} jogadorId={j.id} />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
