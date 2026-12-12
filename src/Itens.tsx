import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { CampoImagem } from "./imagens";

export type TipoEfeito = "none" | "heal" | "attack_bonus";

export type Item = {
  id: string;
  room_id: string;
  name: string;
  description: string | null;
  icon: string | null;
  effect_type: TipoEfeito;
  effect_value: number;
  consumable: boolean;
  image_url: string | null;
};

type JogadorBasico = {
  id: string;
  player_name: string;
  is_master: boolean;
};

const EFEITOS: { valor: TipoEfeito; nome: string }[] = [
  { valor: "none", nome: "Nenhum (só decorativo, como chave ou lanterna)" },
  { valor: "heal", nome: "Regenera vida" },
  { valor: "attack_bonus", nome: "Aumenta o dano de ataque" }
];

export function textoEfeito(item: Pick<Item, "effect_type" | "effect_value" | "consumable">) {
  const efeito =
    item.effect_type === "heal"
      ? `Regenera ${item.effect_value} de vida`
      : item.effect_type === "attack_bonus"
        ? `+${item.effect_value} de dano de ataque`
        : "Sem efeito";

  return efeito + (item.consumable ? " · some ao usar" : " · não some ao usar");
}

// ícone do item: imagem se tiver, senão o emoji
export function IconeItem({
  item,
  tamanho = 22
}: {
  item: { icon: string | null; image_url?: string | null };
  tamanho?: number;
}) {
  if (item.image_url) {
    return (
      <img
        src={item.image_url}
        alt=""
        style={{
          width: tamanho,
          height: tamanho,
          objectFit: "cover",
          borderRadius: 6,
          verticalAlign: "middle"
        }}
      />
    );
  }

  return <span>{item.icon || "📦"}</span>;
}

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: criar, editar, excluir e dar itens                */
/* ------------------------------------------------------------------ */

export function PainelItensMestre({
  roomId,
  jogadores
}: {
  roomId: string;
  jogadores: JogadorBasico[];
}) {
  const [itens, setItens] = useState<Item[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [icone, setIcone] = useState("📦");
  const [efeito, setEfeito] = useState<TipoEfeito>("none");
  const [valor, setValor] = useState("0");
  const [consumivel, setConsumivel] = useState(true);
  const [imagem, setImagem] = useState("");

  const [daritemId, setDarItemId] = useState<string | null>(null);
  const [jogadorDestino, setJogadorDestino] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [aviso, setAviso] = useState("");

  const jogadoresDisponiveis = jogadores.filter((j) => !j.is_master);

  async function carregarItens() {
    const { data, error } = await supabase
      .from("rpg_items")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Erro ao carregar itens:", error.message);
    } else {
      setItens((data as Item[]) || []);
    }

    setCarregando(false);
  }

  useEffect(() => {
    carregarItens();
  }, [roomId]);

  function limparFormulario() {
    setEditandoId(null);
    setNome("");
    setDescricao("");
    setIcone("📦");
    setEfeito("none");
    setValor("0");
    setConsumivel(true);
    setImagem("");
  }

  function prepararEdicao(item: Item) {
    setEditandoId(item.id);
    setNome(item.name);
    setDescricao(item.description || "");
    setIcone(item.icon || "📦");
    setEfeito(item.effect_type);
    setValor(String(item.effect_value));
    setConsumivel(item.consumable);
    setImagem(item.image_url || "");
  }

  async function salvarItem() {
    if (!nome.trim()) {
      alert("Digite o nome do item.");
      return;
    }

    const numero = efeito === "none" ? 0 : Number(valor);

    if (!Number.isInteger(numero) || numero < 0 || numero > 100000) {
      alert("O valor do efeito deve ser um número inteiro entre 0 e 100000.");
      return;
    }

    setSalvando(true);

    const dados = {
      name: nome.trim(),
      description: descricao.trim() || null,
      icon: icone.trim() || "📦",
      effect_type: efeito,
      effect_value: numero,
      consumable: consumivel,
      image_url: imagem.trim() || null
    };

    const resposta = editandoId
      ? await supabase
          .from("rpg_items")
          .update(dados)
          .eq("id", editandoId)
          .eq("room_id", roomId)
      : await supabase.from("rpg_items").insert({ ...dados, room_id: roomId });

    if (resposta.error) {
      alert("Erro ao salvar item: " + resposta.error.message);
    } else {
      limparFormulario();
      await carregarItens();
    }

    setSalvando(false);
  }

  async function excluirItem(item: Item) {
    const confirmou = window.confirm(
      'Excluir o item "' +
        item.name +
        '"?\n\nEle também some do inventário de quem estiver com ele.'
    );

    if (!confirmou) return;

    const { error } = await supabase
      .from("rpg_items")
      .delete()
      .eq("id", item.id)
      .eq("room_id", roomId);

    if (error) {
      alert("Erro ao excluir item: " + error.message);
      return;
    }

    if (editandoId === item.id) limparFormulario();
    if (daritemId === item.id) setDarItemId(null);

    await carregarItens();
  }

  async function darItem(item: Item) {
    if (!jogadorDestino) {
      alert("Escolha o jogador que vai receber o item.");
      return;
    }

    const qtd = Number(quantidade);

    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 999) {
      alert("A quantidade deve ser um número inteiro entre 1 e 999.");
      return;
    }

    const { data: existente, error: erroBusca } = await supabase
      .from("rpg_inventory")
      .select("id, quantity")
      .eq("owner_type", "player")
      .eq("owner_id", jogadorDestino)
      .eq("item_id", item.id)
      .maybeSingle();

    if (erroBusca) {
      alert("Erro ao verificar o inventário: " + erroBusca.message);
      return;
    }

    const resposta = existente
      ? await supabase
          .from("rpg_inventory")
          .update({ quantity: existente.quantity + qtd })
          .eq("id", existente.id)
      : await supabase.from("rpg_inventory").insert({
          room_id: roomId,
          owner_type: "player",
          owner_id: jogadorDestino,
          item_id: item.id,
          quantity: qtd
        });

    if (resposta.error) {
      alert("Erro ao dar o item: " + resposta.error.message);
      return;
    }

    const destino = jogadoresDisponiveis.find((j) => j.id === jogadorDestino);
    setAviso(`${qtd}x ${item.name} entregue para ${destino?.player_name || "o jogador"}.`);
    setDarItemId(null);
    setQuantidade("1");
  }

  return (
    <div>
      <h4>🎁 Itens do mestre</h4>
      <p className="muted">
        Crie qualquer item e escolha o que ele faz. Os itens criados ficam aqui no seu estoque,
        e você pode dar quantos quiser aos jogadores, colocar em baús ou vender nas lojas.
      </p>

      <div className="npc-card">
        <strong>{editandoId ? "Editar item" : "Criar item"}</strong>

        <label className="field">
          Nome do item
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Kit médico"
          />
        </label>

        <label className="field">
          Ícone (um emoji, usado se não houver imagem)
          <input
            value={icone}
            maxLength={4}
            onChange={(e) => setIcone(e.target.value)}
            placeholder="🩹"
          />
        </label>

        <label className="field">
          Descrição
          <input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex: Bandagens e remédios"
          />
        </label>

        <label className="field">
          O que acontece ao usar
          <select value={efeito} onChange={(e) => setEfeito(e.target.value as TipoEfeito)}>
            {EFEITOS.map((ef) => (
              <option key={ef.valor} value={ef.valor}>
                {ef.nome}
              </option>
            ))}
          </select>
        </label>

        {efeito !== "none" && (
          <label className="field">
            {efeito === "heal" ? "Quantidade de vida regenerada" : "Dano de ataque somado"}
            <input
              type="number"
              min="0"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </label>
        )}

        <CampoImagem roomId={roomId} pasta="itens" valor={imagem} aoMudar={setImagem} />

        <label style={{ display: "block", marginBottom: 12 }}>
          <input
            type="checkbox"
            checked={consumivel}
            onChange={(e) => setConsumivel(e.target.checked)}
          />{" "}
          Some do inventário depois de usar
        </label>

        <button className="btn btn-primary btn-sm" disabled={salvando} onClick={salvarItem}>
          {salvando ? "Salvando..." : editandoId ? "Salvar edição" : "Criar item"}
        </button>

        {editandoId && (
          <button className="btn btn-sm" onClick={limparFormulario}>
            Cancelar edição
          </button>
        )}
      </div>

      {aviso && <p style={{ color: "var(--ok)", fontSize: 13 }}>✓ {aviso}</p>}

      <strong>Estoque de itens</strong>

      {carregando && <p className="muted">Carregando itens...</p>}

      {!carregando && itens.length === 0 && (
        <div className="empty">Nenhum item criado ainda.</div>
      )}

      {itens.map((item) => (
        <div key={item.id} className="npc-card">
          <strong>
            <IconeItem item={item} /> {item.name}
          </strong>

          {item.description && (
            <p className="muted" style={{ margin: "4px 0" }}>
              {item.description}
            </p>
          )}

          <p className="muted" style={{ margin: "4px 0 8px" }}>
            {textoEfeito(item)}
          </p>

          <button className="btn btn-sm" onClick={() => prepararEdicao(item)}>
            Editar
          </button>

          <button
            className="btn btn-sm"
            onClick={() => {
              setDarItemId(daritemId === item.id ? null : item.id);
              setAviso("");
            }}
          >
            Dar a um jogador
          </button>

          <button className="btn btn-sm btn-danger" onClick={() => excluirItem(item)}>
            Excluir
          </button>

          {daritemId === item.id && (
            <div style={{ marginTop: 10 }}>
              {jogadoresDisponiveis.length === 0 ? (
                <p className="muted">Nenhum jogador na sala para receber o item.</p>
              ) : (
                <>
                  <label className="field">
                    Jogador
                    <select
                      value={jogadorDestino}
                      onChange={(e) => setJogadorDestino(e.target.value)}
                    >
                      <option value="">Escolha...</option>
                      {jogadoresDisponiveis.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.player_name}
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

                  <button className="btn btn-primary btn-sm" onClick={() => darItem(item)}>
                    Entregar
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* INVENTÁRIO DO JOGADOR: lista e uso dos itens                        */
/* ------------------------------------------------------------------ */

type LinhaInventario = {
  id: string;
  quantity: number;
  item: Item;
};

export function InventarioJogador({
  roomId,
  playerId,
  aoUsou,
  aoFechar
}: {
  roomId: string;
  playerId: string;
  aoUsou?: () => void | Promise<void>;
  aoFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<LinhaInventario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [usando, setUsando] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState("");

  async function carregarInventario() {
    const { data, error } = await supabase
      .from("rpg_inventory")
      .select("id, quantity, rpg_items(*)")
      .eq("owner_type", "player")
      .eq("owner_id", playerId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Erro ao carregar inventário:", error.message);
      setCarregando(false);
      return;
    }

    const convertidas: LinhaInventario[] = ((data as any[]) || [])
      .map((linha) => {
        const item = Array.isArray(linha.rpg_items) ? linha.rpg_items[0] : linha.rpg_items;
        return item ? { id: linha.id, quantity: linha.quantity, item: item as Item } : null;
      })
      .filter((l): l is LinhaInventario => l !== null);

    setLinhas(convertidas);
    setCarregando(false);
  }

  useEffect(() => {
    carregarInventario();

    // atualização automática (rede de segurança caso o tempo real não esteja ligado)
    const intervalo = setInterval(carregarInventario, 4000);

    const canal = supabase
      .channel("inventario-" + playerId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rpg_inventory",
          filter: "room_id=eq." + roomId
        },
        carregarInventario
      )
      .subscribe();

    return () => {
      clearInterval(intervalo);
      supabase.removeChannel(canal);
    };
  }, [roomId, playerId]);

  async function usarItem(linha: LinhaInventario) {
    if (usando) return;

    setUsando(linha.id);
    setMensagem("");

    const { data, error } = await supabase.rpc("rpg_use_item", {
      p_inventory_id: linha.id
    });

    if (error) {
      setMensagem("Não foi possível usar o item: " + error.message);
      setUsando(null);
      return;
    }

    setMensagem((data as any)?.message || "Item usado.");

    await carregarInventario();

    if (aoUsou) await aoUsou();

    setUsando(null);
  }

  return (
    <div>
      <h3>🎒 Inventário</h3>

      {carregando && <p className="muted">Carregando seus itens...</p>}

      {!carregando && linhas.length === 0 && (
        <div className="empty">
          Seu inventário está vazio. O mestre pode te entregar itens, você pode achar em baús
          ou comprar em lojas.
        </div>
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

            <div className="muted" style={{ fontSize: 12 }}>
              {textoEfeito(linha.item)}
            </div>
          </div>

          <button
            className="btn btn-sm btn-primary"
            disabled={usando === linha.id}
            onClick={() => usarItem(linha)}
          >
            {usando === linha.id ? "Usando..." : "Usar"}
          </button>
        </div>
      ))}

      {mensagem && <p style={{ marginTop: 10 }}>{mensagem}</p>}

      <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={aoFechar}>
        Fechar
      </button>
    </div>
  );
}
