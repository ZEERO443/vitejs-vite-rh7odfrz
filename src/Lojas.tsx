import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { IconeItem, textoEfeito } from "./Itens";
import type { Item, TipoEfeito } from "./Itens";
import { CampoImagem } from "./imagens";

export type Loja = {
  id: string;
  room_id: string;
  name: string;
  icon: string | null;
  image_url: string | null;
  position_x: number;
  position_y: number;
  is_hidden: boolean;
};

// distância máxima (em pixels do mapa) para o jogador conseguir abrir a loja
export const RAIO_LOJA = 220;

// ícone da loja: imagem se tiver, senão o emoji
export function IconeLoja({
  loja,
  tamanho
}: {
  loja: Pick<Loja, "name" | "icon" | "image_url">;
  tamanho?: number;
}) {
  if (loja.image_url) {
    return (
      <img
        src={loja.image_url}
        alt={loja.name}
        style={
          tamanho
            ? {
                width: tamanho,
                height: tamanho,
                objectFit: "cover",
                borderRadius: 8,
                verticalAlign: "middle"
              }
            : undefined
        }
      />
    );
  }

  return <span>{loja.icon || "🏪"}</span>;
}

/* ------------------------------------------------------------------ */
/* PAINEL DO MESTRE: criar, mostrar, mover, excluir lojas e dar ouro   */
/* ------------------------------------------------------------------ */

type JogadorBasico = {
  id: string;
  player_name: string;
  is_master: boolean;
  gold?: number;
};

export function PainelLojasMestre({
  roomId,
  lojas,
  jogadores,
  aoMudar,
  aoMudarOuro,
  aoAbrir,
  aoMover
}: {
  roomId: string;
  lojas: Loja[];
  jogadores: JogadorBasico[];
  aoMudar: () => void | Promise<void>;
  aoMudarOuro: () => void | Promise<void>;
  aoAbrir: (id: string) => void;
  aoMover: (id: string) => void;
}) {
  const [nome, setNome] = useState("");
  const [icone, setIcone] = useState("🏪");
  const [imagem, setImagem] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [jogadorOuro, setJogadorOuro] = useState("");
  const [quantiaOuro, setQuantiaOuro] = useState("10");
  const [avisoOuro, setAvisoOuro] = useState("");

  const jogadoresDisponiveis = jogadores.filter((j) => !j.is_master);

  async function criarLoja() {
    setSalvando(true);

    const { error } = await supabase.from("rpg_shops").insert({
      room_id: roomId,
      name: nome.trim() || "Loja",
      icon: icone.trim() || "🏪",
      image_url: imagem.trim() || null,
      position_x: 200 + (lojas.length % 5) * 80,
      position_y: 450 + (lojas.length % 3) * 80,
      is_hidden: true
    });

    if (error) {
      alert("Erro ao criar loja: " + error.message);
    } else {
      setNome("");
      setIcone("🏪");
      setImagem("");
      await aoMudar();
    }

    setSalvando(false);
  }

  async function alternarOculto(loja: Loja) {
    const { data, error } = await supabase
      .from("rpg_shops")
      .update({ is_hidden: !loja.is_hidden })
      .eq("id", loja.id)
      .eq("room_id", roomId)
      .select();

    if (error) alert("Erro ao alterar a loja: " + error.message);
    else if (!data || data.length === 0) alert("O banco não gravou a mudança da loja.");

    await aoMudar();
  }

  async function excluirLoja(loja: Loja) {
    if (!window.confirm('Excluir a loja "' + loja.name + '" e todos os itens à venda nela?')) return;

    const { error } = await supabase
      .from("rpg_shops")
      .delete()
      .eq("id", loja.id)
      .eq("room_id", roomId);

    if (error) alert("Erro ao excluir loja: " + error.message);

    await aoMudar();
  }

  async function mexerNoOuro(sinal: 1 | -1) {
    if (!jogadorOuro) {
      alert("Escolha o jogador.");
      return;
    }

    const qtd = Number(quantiaOuro);

    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 1000000) {
      alert("A quantia deve ser um número inteiro entre 1 e 1000000.");
      return;
    }

    const { data, error } = await supabase.rpc("rpg_give_gold", {
      p_player_id: jogadorOuro,
      p_amount: qtd * sinal
    });

    if (error) {
      alert("Erro ao mexer no ouro: " + error.message);
      return;
    }

    const alvo = jogadoresDisponiveis.find((j) => j.id === jogadorOuro);
    setAvisoOuro(`${alvo?.player_name || "O jogador"} agora tem ${(data as any)?.gold} de ouro.`);
    await aoMudarOuro();
  }

  return (
    <div>
      <h4>🏪 Lojas do mapa</h4>
      <p className="muted">
        Toda loja nova nasce fechada: coloque os itens à venda e depois clique em Mostrar.
        Os jogadores só conseguem entrar chegando perto do ícone.
      </p>

      <div className="npc-card">
        <strong>Criar loja</strong>

        <label className="field">
          Nome da loja
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Armas do Ferreiro"
          />
        </label>

        <label className="field">
          Ícone (um emoji, usado se não houver imagem)
          <input
            value={icone}
            maxLength={4}
            onChange={(e) => setIcone(e.target.value)}
            placeholder="🏪"
          />
        </label>

        <CampoImagem roomId={roomId} pasta="lojas" valor={imagem} aoMudar={setImagem} />

        <button className="btn btn-primary btn-sm" disabled={salvando} onClick={criarLoja}>
          {salvando ? "Criando..." : "Criar loja"}
        </button>
      </div>

      <strong>Lojas criadas</strong>

      {lojas.length === 0 && <div className="empty">Nenhuma loja criada ainda.</div>}

      {lojas.map((loja) => (
        <div key={loja.id} className="npc-card">
          <strong>
            <IconeLoja loja={loja} tamanho={22} /> {loja.name}
          </strong>
          <p className="muted" style={{ margin: "4px 0 8px" }}>
            {loja.is_hidden ? "🔒 Fechada (jogadores não veem)" : "🔓 Aberta para os jogadores"}
          </p>

          <button className="btn btn-sm" onClick={() => aoAbrir(loja.id)}>
            Abrir / editar
          </button>

          <button className="btn btn-sm" onClick={() => alternarOculto(loja)}>
            {loja.is_hidden ? "Mostrar" : "Ocultar"}
          </button>

          <button className="btn btn-sm" onClick={() => aoMover(loja.id)}>
            Mover
          </button>

          <button className="btn btn-sm btn-danger" onClick={() => excluirLoja(loja)}>
            Excluir
          </button>
        </div>
      ))}

      <div className="npc-card">
        <strong>💰 Ouro dos jogadores</strong>
        <p className="muted">É com ouro que os jogadores compram nas lojas.</p>

        {jogadoresDisponiveis.length === 0 ? (
          <p className="muted">Nenhum jogador na sala ainda.</p>
        ) : (
          <>
            {jogadoresDisponiveis.map((j) => (
              <div key={j.id} className="row">
                <span>{j.player_name}</span>
                <span className="muted">💰 {j.gold ?? 0}</span>
              </div>
            ))}

            <label className="field" style={{ marginTop: 10 }}>
              Jogador
              <select value={jogadorOuro} onChange={(e) => setJogadorOuro(e.target.value)}>
                <option value="">Escolha...</option>
                {jogadoresDisponiveis.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.player_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Quantia
              <input
                type="number"
                min="1"
                value={quantiaOuro}
                onChange={(e) => setQuantiaOuro(e.target.value)}
              />
            </label>

            <button className="btn btn-primary btn-sm" onClick={() => mexerNoOuro(1)}>
              Dar ouro
            </button>

            <button className="btn btn-sm btn-danger" onClick={() => mexerNoOuro(-1)}>
              Tirar ouro
            </button>

            {avisoOuro && <p style={{ color: "var(--ok)", fontSize: 13 }}>✓ {avisoOuro}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CONTEÚDO DA LOJA: o jogador compra, o mestre edita tudo             */
/* ------------------------------------------------------------------ */

type LinhaLoja = {
  id: string;
  price: number;
  item: Item;
};

export function ConteudoLoja({
  loja,
  souMestre,
  playerId,
  ouro,
  aoMudar,
  aoComprou,
  aoFechar
}: {
  loja: Loja;
  souMestre: boolean;
  playerId: string;
  ouro: number;
  aoMudar: () => void | Promise<void>;
  aoComprou?: () => void | Promise<void>;
  aoFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<LinhaLoja[]>([]);
  const [itensDaSala, setItensDaSala] = useState<Item[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [nome, setNome] = useState(loja.name);
  const [icone, setIcone] = useState(loja.icon || "🏪");
  const [imagem, setImagem] = useState(loja.image_url || "");
  const [itemEscolhido, setItemEscolhido] = useState("");
  const [preco, setPreco] = useState("10");

  // criar item novo direto na loja
  const [novoNome, setNovoNome] = useState("");
  const [novoDescricao, setNovoDescricao] = useState("");
  const [novoIcone, setNovoIcone] = useState("🔑");
  const [novoImagem, setNovoImagem] = useState("");
  const [novoEfeito, setNovoEfeito] = useState<TipoEfeito>("none");
  const [novoValor, setNovoValor] = useState("0");
  const [novoConsumivel, setNovoConsumivel] = useState(true);
  const [novoPreco, setNovoPreco] = useState("10");
  const [criandoItem, setCriandoItem] = useState(false);

  useEffect(() => {
    setNome(loja.name);
    setIcone(loja.icon || "🏪");
    setImagem(loja.image_url || "");
  }, [loja.id]);

  async function carregarConteudo() {
    const { data, error } = await supabase
      .from("rpg_shop_items")
      .select("id, price, rpg_items(*)")
      .eq("shop_id", loja.id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Erro ao carregar a loja:", error.message);
      setCarregando(false);
      return;
    }

    const convertidas: LinhaLoja[] = ((data as any[]) || [])
      .map((linha) => {
        const item = Array.isArray(linha.rpg_items) ? linha.rpg_items[0] : linha.rpg_items;
        return item ? { id: linha.id, price: linha.price, item: item as Item } : null;
      })
      .filter((l): l is LinhaLoja => l !== null);

    setLinhas(convertidas);
    setCarregando(false);
  }

  async function carregarItensDaSala() {
    const { data, error } = await supabase
      .from("rpg_items")
      .select("*")
      .eq("room_id", loja.room_id)
      .order("created_at", { ascending: true });

    if (!error) setItensDaSala((data as Item[]) || []);
  }

  useEffect(() => {
    carregarConteudo();
    if (souMestre) carregarItensDaSala();

    const intervalo = setInterval(carregarConteudo, 3000);
    return () => clearInterval(intervalo);
  }, [loja.id, souMestre]);

  // ---------- jogador ----------
  async function comprar(linha: LinhaLoja) {
    if (ocupado) return;

    setOcupado(linha.id);
    setMensagem("");

    const { data, error } = await supabase.rpc("rpg_buy_shop_item", {
      p_shop_item_id: linha.id,
      p_player_id: playerId,
      p_quantity: 1
    });

    if (error) {
      setMensagem("Não foi possível comprar: " + error.message);
    } else {
      setMensagem((data as any)?.message || "Compra feita.");
      if (aoComprou) await aoComprou();
    }

    await carregarConteudo();
    setOcupado(null);
  }

  // ---------- mestre ----------
  async function salvarDados() {
    const { data, error } = await supabase
      .from("rpg_shops")
      .update({
        name: nome.trim() || "Loja",
        icon: icone.trim() || "🏪",
        image_url: imagem.trim() || null
      })
      .eq("id", loja.id)
      .eq("room_id", loja.room_id)
      .select();

    if (error) alert("Erro ao salvar a loja: " + error.message);
    else if (!data || data.length === 0) alert("O banco não gravou a mudança da loja.");
    else setMensagem("Loja atualizada.");

    await aoMudar();
  }

  async function alternarOculto() {
    const { error } = await supabase
      .from("rpg_shops")
      .update({ is_hidden: !loja.is_hidden })
      .eq("id", loja.id)
      .eq("room_id", loja.room_id);

    if (error) alert("Erro ao alterar a loja: " + error.message);

    await aoMudar();
  }

  async function colocarItem() {
    if (!itemEscolhido) {
      alert("Escolha o item que vai ser vendido.");
      return;
    }

    const valor = Number(preco);

    if (!Number.isInteger(valor) || valor < 0 || valor > 1000000) {
      alert("O preço deve ser um número inteiro entre 0 e 1000000.");
      return;
    }

    const { data: existente, error: erroBusca } = await supabase
      .from("rpg_shop_items")
      .select("id")
      .eq("shop_id", loja.id)
      .eq("item_id", itemEscolhido)
      .maybeSingle();

    if (erroBusca) {
      alert("Erro ao verificar a loja: " + erroBusca.message);
      return;
    }

    const resposta = existente
      ? await supabase.from("rpg_shop_items").update({ price: valor }).eq("id", existente.id)
      : await supabase.from("rpg_shop_items").insert({
          shop_id: loja.id,
          item_id: itemEscolhido,
          price: valor
        });

    if (resposta.error) {
      alert("Erro ao colocar o item à venda: " + resposta.error.message);
      return;
    }

    setMensagem(existente ? "Preço atualizado." : "Item colocado à venda.");
    await carregarConteudo();
  }

  // cria um item novo (qualquer nome, enfeite ou com efeito) e já coloca à venda nesta loja
  async function criarItemNaLoja() {
    if (!novoNome.trim()) {
      alert("Digite o nome do item.");
      return;
    }

    const valorEfeito = novoEfeito === "none" ? 0 : Number(novoValor);

    if (!Number.isInteger(valorEfeito) || valorEfeito < 0 || valorEfeito > 100000) {
      alert("O valor do efeito deve ser um número inteiro entre 0 e 100000.");
      return;
    }

    const valorPreco = Number(novoPreco);

    if (!Number.isInteger(valorPreco) || valorPreco < 0 || valorPreco > 1000000) {
      alert("O preço deve ser um número inteiro entre 0 e 1000000.");
      return;
    }

    setCriandoItem(true);

    const { data: criado, error: erroItem } = await supabase
      .from("rpg_items")
      .insert({
        room_id: loja.room_id,
        name: novoNome.trim(),
        description: novoDescricao.trim() || null,
        icon: novoIcone.trim() || "📦",
        image_url: novoImagem.trim() || null,
        effect_type: novoEfeito,
        effect_value: valorEfeito,
        // enfeite (chave, lanterna...) não some ao usar
        consumable: novoEfeito === "none" ? false : novoConsumivel
      })
      .select()
      .single();

    if (erroItem || !criado) {
      alert("Erro ao criar o item: " + (erroItem?.message || "sem resposta do banco"));
      setCriandoItem(false);
      return;
    }

    const { error: erroVenda } = await supabase.from("rpg_shop_items").insert({
      shop_id: loja.id,
      item_id: criado.id,
      price: valorPreco
    });

    if (erroVenda) {
      alert(
        "O item foi criado, mas não foi colocado à venda: " +
          erroVenda.message +
          ". Ele está no seu estoque de itens."
      );
    } else {
      setMensagem(`"${criado.name}" criado e colocado à venda.`);
      setNovoNome("");
      setNovoDescricao("");
      setNovoIcone("🔑");
      setNovoImagem("");
      setNovoEfeito("none");
      setNovoValor("0");
      setNovoConsumivel(true);
      setNovoPreco("10");
    }

    await carregarConteudo();
    await carregarItensDaSala();
    setCriandoItem(false);
  }

  async function mudarPreco(linha: LinhaLoja) {
    const texto = window.prompt("Novo preço de " + linha.item.name + ":", String(linha.price));
    if (texto === null) return;

    const valor = Number(texto);

    if (!Number.isInteger(valor) || valor < 0 || valor > 1000000) {
      alert("O preço deve ser um número inteiro entre 0 e 1000000.");
      return;
    }

    const { error } = await supabase
      .from("rpg_shop_items")
      .update({ price: valor })
      .eq("id", linha.id);

    if (error) alert("Erro ao mudar o preço: " + error.message);

    await carregarConteudo();
  }

  async function tirarItem(linha: LinhaLoja) {
    const { error } = await supabase.from("rpg_shop_items").delete().eq("id", linha.id);

    if (error) alert("Erro ao tirar o item: " + error.message);

    await carregarConteudo();
  }

  return (
    <div>
      <h3>
        <IconeLoja loja={loja} tamanho={28} /> {loja.name}
      </h3>

      {!souMestre && <p className="muted">Seu ouro: 💰 {ouro}</p>}

      {souMestre && (
        <div className="master-section">
          <p className="muted">
            {loja.is_hidden ? "🔒 Fechada (jogadores não veem)" : "🔓 Aberta para os jogadores"}
          </p>

          <button className="btn btn-sm" onClick={alternarOculto}>
            {loja.is_hidden ? "Mostrar loja" : "Ocultar loja"}
          </button>

          <label className="field" style={{ marginTop: 10 }}>
            Nome da loja
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>

          <label className="field">
            Ícone (um emoji, usado se não houver imagem)
            <input value={icone} maxLength={4} onChange={(e) => setIcone(e.target.value)} />
          </label>

          <CampoImagem roomId={loja.room_id} pasta="lojas" valor={imagem} aoMudar={setImagem} />

          <button className="btn btn-primary btn-sm" onClick={salvarDados}>
            Salvar nome e imagem
          </button>
        </div>
      )}

      <strong>À venda</strong>

      {carregando && <p className="muted">Abrindo a loja...</p>}

      {!carregando && linhas.length === 0 && (
        <div className="empty">Esta loja ainda não tem nada à venda.</div>
      )}

      {linhas.map((linha) => (
        <div key={linha.id} className="stat-row">
          <div>
            <strong>
              <IconeItem item={linha.item} tamanho={28} /> {linha.item.name}
            </strong>

            {linha.item.description && (
              <div className="muted" style={{ fontSize: 12 }}>
                {linha.item.description}
              </div>
            )}

            <div className="muted" style={{ fontSize: 12 }}>
              {textoEfeito(linha.item)}
            </div>

            <div style={{ fontSize: 13, marginTop: 2 }}>💰 {linha.price}</div>
          </div>

          <div className="stat-ctrl">
            {souMestre ? (
              <>
                <button className="btn btn-sm" onClick={() => mudarPreco(linha)}>
                  Preço
                </button>
                <button className="btn btn-sm btn-danger" onClick={() => tirarItem(linha)}>
                  Tirar
                </button>
              </>
            ) : (
              <button
                className="btn btn-sm btn-primary"
                disabled={ocupado === linha.id || ouro < linha.price}
                onClick={() => comprar(linha)}
              >
                {ouro < linha.price ? "Sem ouro" : "Comprar"}
              </button>
            )}
          </div>
        </div>
      ))}

      {souMestre && (
        <div className="master-section">
          <strong>✨ Criar item novo para esta loja</strong>
          <p className="muted">
            Dê qualquer nome. Deixe "Enfeite" para itens sem efeito, como chave ou lanterna.
          </p>

          <label className="field">
            Nome do item
            <input
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              placeholder="Ex: Chave enferrujada"
            />
          </label>

          <label className="field">
            Ícone (um emoji, usado se não houver imagem)
            <input
              value={novoIcone}
              maxLength={4}
              onChange={(e) => setNovoIcone(e.target.value)}
              placeholder="🔦"
            />
          </label>

          <CampoImagem
            roomId={loja.room_id}
            pasta="itens"
            valor={novoImagem}
            aoMudar={setNovoImagem}
          />

          <label className="field">
            Descrição
            <input
              value={novoDescricao}
              onChange={(e) => setNovoDescricao(e.target.value)}
              placeholder="Ex: Abre a porta da masmorra"
            />
          </label>

          <label className="field">
            Tipo do item
            <select
              value={novoEfeito}
              onChange={(e) => setNovoEfeito(e.target.value as TipoEfeito)}
            >
              <option value="none">Enfeite (sem efeito, como chave ou lanterna)</option>
              <option value="heal">Regenera vida</option>
              <option value="attack_bonus">Aumenta o dano de ataque</option>
            </select>
          </label>

          {novoEfeito !== "none" && (
            <>
              <label className="field">
                {novoEfeito === "heal" ? "Quantidade de vida regenerada" : "Dano de ataque somado"}
                <input
                  type="number"
                  min="0"
                  value={novoValor}
                  onChange={(e) => setNovoValor(e.target.value)}
                />
              </label>

              <label style={{ display: "block", marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={novoConsumivel}
                  onChange={(e) => setNovoConsumivel(e.target.checked)}
                />{" "}
                Some do inventário depois de usar
              </label>
            </>
          )}

          <label className="field">
            Preço (em ouro)
            <input
              type="number"
              min="0"
              value={novoPreco}
              onChange={(e) => setNovoPreco(e.target.value)}
            />
          </label>

          <button
            className="btn btn-primary btn-sm"
            disabled={criandoItem}
            onClick={criarItemNaLoja}
          >
            {criandoItem ? "Criando..." : "Criar e colocar à venda"}
          </button>
        </div>
      )}

      {souMestre && (
        <div className="master-section">
          <strong>Colocar item já criado à venda</strong>

          {itensDaSala.length === 0 ? (
            <p className="muted">
              Você ainda não criou itens. Crie no painel "Itens do mestre": os mesmos itens do
              baú servem para a loja.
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
                Preço (em ouro)
                <input
                  type="number"
                  min="0"
                  value={preco}
                  onChange={(e) => setPreco(e.target.value)}
                />
              </label>

              <button className="btn btn-primary btn-sm" onClick={colocarItem}>
                Colocar à venda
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
