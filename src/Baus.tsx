import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { IconeItem } from "./Itens";
import type { Item } from "./Itens";

export type Bau = {
  id: string;
  room_id: string;
  name: string;
  icon: string | null;
  position_x: number;
  position_y: number;
  is_hidden: boolean;
};

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: criar, ocultar, mover e excluir baús              */
/* ------------------------------------------------------------------ */

export function PainelBausMestre({
  roomId,
  baus,
  aoMudar,
  aoAbrir,
  aoMover
}: {
  roomId: string;
  baus: Bau[];
  aoMudar: () => void | Promise<void>;
  aoAbrir: (id: string) => void;
  aoMover: (id: string) => void;
}) {
  const [nome, setNome] = useState("");
  const [icone, setIcone] = useState("🧰");
  const [salvando, setSalvando] = useState(false);

  async function criarBau() {
    setSalvando(true);

    const { error } = await supabase.from("rpg_chests").insert({
      room_id: roomId,
      name: nome.trim() || "Baú",
      icon: icone.trim() || "🧰",
      position_x: 150 + (baus.length % 5) * 80,
      position_y: 300 + (baus.length % 3) * 80,
      is_hidden: true
    });

    if (error) {
      alert("Erro ao criar baú: " + error.message);
    } else {
      setNome("");
      setIcone("🧰");
      await aoMudar();
    }

    setSalvando(false);
  }

  async function alternarOculto(bau: Bau) {
    const { data, error } = await supabase
      .from("rpg_chests")
      .update({ is_hidden: !bau.is_hidden })
      .eq("id", bau.id)
      .eq("room_id", roomId)
      .select();

    if (error) alert("Erro ao alterar o baú: " + error.message);
    else if (!data || data.length === 0) alert("O banco não gravou a mudança do baú.");

    await aoMudar();
  }

  async function excluirBau(bau: Bau) {
    if (!window.confirm('Excluir o baú "' + bau.name + '" e tudo que está dentro dele?')) return;

    const { error } = await supabase
      .from("rpg_chests")
      .delete()
      .eq("id", bau.id)
      .eq("room_id", roomId);

    if (error) alert("Erro ao excluir baú: " + error.message);

    await aoMudar();
  }

  return (
    <div>
      <h4>🧰 Baús do mapa</h4>
      <p className="muted">
        Todo baú novo nasce oculto: encha de itens e depois clique em Mostrar para os
        jogadores verem.
      </p>

      <div className="npc-card">
        <strong>Criar baú</strong>

        <label className="field">
          Nome do baú
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Baú da masmorra"
          />
        </label>

        <label className="field">
          Ícone (um emoji)
          <input
            value={icone}
            maxLength={4}
            onChange={(e) => setIcone(e.target.value)}
            placeholder="🧰"
          />
        </label>

        <button className="btn btn-primary btn-sm" disabled={salvando} onClick={criarBau}>
          {salvando ? "Criando..." : "Criar baú"}
        </button>
      </div>

      <strong>Baús criados</strong>

      {baus.length === 0 && <div className="empty">Nenhum baú criado ainda.</div>}

      {baus.map((bau) => (
        <div key={bau.id} className="npc-card">
          <strong>
            {bau.icon || "🧰"} {bau.name}
          </strong>
          <p className="muted" style={{ margin: "4px 0 8px" }}>
            {bau.is_hidden ? "🙈 Oculto dos jogadores" : "👁️ Visível para os jogadores"}
          </p>

          <button className="btn btn-sm" onClick={() => aoAbrir(bau.id)}>
            Abrir / editar
          </button>

          <button className="btn btn-sm" onClick={() => alternarOculto(bau)}>
            {bau.is_hidden ? "Mostrar" : "Ocultar"}
          </button>

          <button className="btn btn-sm" onClick={() => aoMover(bau.id)}>
            Mover
          </button>

          <button className="btn btn-sm btn-danger" onClick={() => excluirBau(bau)}>
            Excluir
          </button>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CONTEÚDO DO BAÚ: o jogador pega itens, o mestre edita tudo          */
/* ------------------------------------------------------------------ */

type LinhaBau = {
  id: string;
  quantity: number;
  item: Item;
};

export function ConteudoBau({
  bau,
  souMestre,
  playerId,
  aoMudar,
  aoPegou,
  aoFechar
}: {
  bau: Bau;
  souMestre: boolean;
  playerId: string;
  aoMudar: () => void | Promise<void>;
  aoPegou?: () => void | Promise<void>;
  aoFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<LinhaBau[]>([]);
  const [itensDaSala, setItensDaSala] = useState<Item[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [nome, setNome] = useState(bau.name);
  const [icone, setIcone] = useState(bau.icon || "🧰");
  const [itemEscolhido, setItemEscolhido] = useState("");
  const [quantidade, setQuantidade] = useState("1");

  useEffect(() => {
    setNome(bau.name);
    setIcone(bau.icon || "🧰");
  }, [bau.id]);

  async function carregarConteudo() {
    const { data, error } = await supabase
      .from("rpg_chest_items")
      .select("id, quantity, rpg_items(*)")
      .eq("chest_id", bau.id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Erro ao carregar o baú:", error.message);
      setCarregando(false);
      return;
    }

    const convertidas: LinhaBau[] = ((data as any[]) || [])
      .map((linha) => {
        const item = Array.isArray(linha.rpg_items) ? linha.rpg_items[0] : linha.rpg_items;
        return item ? { id: linha.id, quantity: linha.quantity, item: item as Item } : null;
      })
      .filter((l): l is LinhaBau => l !== null);

    setLinhas(convertidas);
    setCarregando(false);
  }

  async function carregarItensDaSala() {
    const { data, error } = await supabase
      .from("rpg_items")
      .select("*")
      .eq("room_id", bau.room_id)
      .order("created_at", { ascending: true });

    if (!error) setItensDaSala((data as Item[]) || []);
  }

  useEffect(() => {
    carregarConteudo();
    if (souMestre) carregarItensDaSala();

    const intervalo = setInterval(carregarConteudo, 3000);
    return () => clearInterval(intervalo);
  }, [bau.id, souMestre]);

  // ---------- jogador ----------
  async function pegar(linha: LinhaBau, todos: boolean) {
    if (ocupado) return;

    setOcupado(linha.id);
    setMensagem("");

    const { data, error } = await supabase.rpc("rpg_take_chest_item", {
      p_chest_item_id: linha.id,
      p_player_id: playerId,
      p_quantity: todos ? null : 1
    });

    if (error) {
      setMensagem("Não foi possível pegar: " + error.message);
    } else {
      setMensagem((data as any)?.message || "Item pego.");
      if (aoPegou) await aoPegou();
    }

    await carregarConteudo();
    setOcupado(null);
  }

  // ---------- mestre ----------
  async function salvarDados() {
    const { data, error } = await supabase
      .from("rpg_chests")
      .update({ name: nome.trim() || "Baú", icon: icone.trim() || "🧰" })
      .eq("id", bau.id)
      .eq("room_id", bau.room_id)
      .select();

    if (error) alert("Erro ao salvar o baú: " + error.message);
    else if (!data || data.length === 0) alert("O banco não gravou a mudança do baú.");
    else setMensagem("Baú atualizado.");

    await aoMudar();
  }

  async function alternarOculto() {
    const { error } = await supabase
      .from("rpg_chests")
      .update({ is_hidden: !bau.is_hidden })
      .eq("id", bau.id)
      .eq("room_id", bau.room_id);

    if (error) alert("Erro ao alterar o baú: " + error.message);

    await aoMudar();
  }

  async function colocarItem() {
    if (!itemEscolhido) {
      alert("Escolha o item que vai ficar no baú.");
      return;
    }

    const qtd = Number(quantidade);

    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 999) {
      alert("A quantidade deve ser um número inteiro entre 1 e 999.");
      return;
    }

    const { data: existente, error: erroBusca } = await supabase
      .from("rpg_chest_items")
      .select("id, quantity")
      .eq("chest_id", bau.id)
      .eq("item_id", itemEscolhido)
      .maybeSingle();

    if (erroBusca) {
      alert("Erro ao verificar o baú: " + erroBusca.message);
      return;
    }

    const resposta = existente
      ? await supabase
          .from("rpg_chest_items")
          .update({ quantity: existente.quantity + qtd })
          .eq("id", existente.id)
      : await supabase.from("rpg_chest_items").insert({
          chest_id: bau.id,
          item_id: itemEscolhido,
          quantity: qtd
        });

    if (resposta.error) {
      alert("Erro ao colocar o item: " + resposta.error.message);
      return;
    }

    setQuantidade("1");
    setMensagem("Item colocado no baú.");
    await carregarConteudo();
  }

  async function tirarItem(linha: LinhaBau) {
    const { error } = await supabase.from("rpg_chest_items").delete().eq("id", linha.id);

    if (error) alert("Erro ao tirar o item: " + error.message);

    await carregarConteudo();
  }

  return (
    <div>
      <h3>
        {bau.icon || "🧰"} {bau.name}
      </h3>

      {souMestre && (
        <div className="master-section">
          <p className="muted">
            {bau.is_hidden ? "🙈 Oculto dos jogadores" : "👁️ Visível para os jogadores"}
          </p>

          <button className="btn btn-sm" onClick={alternarOculto}>
            {bau.is_hidden ? "Mostrar baú" : "Ocultar baú"}
          </button>

          <label className="field" style={{ marginTop: 10 }}>
            Nome do baú
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>

          <label className="field">
            Ícone (um emoji)
            <input value={icone} maxLength={4} onChange={(e) => setIcone(e.target.value)} />
          </label>

          <button className="btn btn-primary btn-sm" onClick={salvarDados}>
            Salvar nome e ícone
          </button>
        </div>
      )}

      <strong>Dentro do baú</strong>

      {carregando && <p className="muted">Abrindo o baú...</p>}

      {!carregando && linhas.length === 0 && (
        <div className="empty">O baú está vazio.</div>
      )}

      {linhas.map((linha) => (
        <div key={linha.id} className="stat-row">
          <div>
            <strong>
              <IconeItem item={linha.item} tamanho={28} /> {linha.item.name}
              {linha.quantity > 1 ? ` x${linha.quantity}` : ""}
            </strong>

            {linha.item.description && (
              <div className="muted" style={{ fontSize: 12 }}>
                {linha.item.description}
              </div>
            )}
          </div>

          <div className="stat-ctrl">
            {souMestre ? (
              <button className="btn btn-sm btn-danger" onClick={() => tirarItem(linha)}>
                Tirar
              </button>
            ) : (
              <>
                {linha.quantity > 1 && (
                  <button
                    className="btn btn-sm"
                    disabled={ocupado === linha.id}
                    onClick={() => pegar(linha, false)}
                  >
                    Pegar 1
                  </button>
                )}

                <button
                  className="btn btn-sm btn-primary"
                  disabled={ocupado === linha.id}
                  onClick={() => pegar(linha, true)}
                >
                  {linha.quantity > 1 ? "Pegar tudo" : "Pegar"}
                </button>
              </>
            )}
          </div>
        </div>
      ))}

      {souMestre && (
        <div className="master-section">
          <strong>Colocar item no baú</strong>

          {itensDaSala.length === 0 ? (
            <p className="muted">
              Você ainda não criou itens. Crie no painel "Itens do mestre".
            </p>
          ) : (
            <>
              <label className="field">
                Item
                <select value={itemEscolhido} onChange={(e) => setItemEscolhido(e.target.value)}>
                  <option value="">Escolha...</option>
                  {itensDaSala.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.icon || "📦"} {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                Quantidade
                <input
                  type="number"
                  min="1"
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                />
              </label>

              <button className="btn btn-primary btn-sm" onClick={colocarItem}>
                Colocar no baú
              </button>
            </>
          )}
        </div>
      )}

      {mensagem && <p style={{ marginTop: 10 }}>{mensagem}</p>}

      <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={aoFechar}>
        Fechar
      </button>
    </div>
  );
}
