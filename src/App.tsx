import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import GameMap from "./GameMap";
import Login from "./Login";
import Inicio from "./Inicio";
import "./tema.css";

const LIMITE_SALAS = 2;

function App() {
  const [usuario, setUsuario] = useState<any>(null);
  const [perfil, setPerfil] = useState<any>(null);
  const [carregandoPerfil, setCarregandoPerfil] = useState(true);

  const [mostrarAventuras, setMostrarAventuras] = useState(false);

  const [salas, setSalas] = useState<any[]>([]);
  const [nomeSala, setNomeSala] = useState("");
  const [nomeMestre, setNomeMestre] = useState("");
  const [maxJogadores, setMaxJogadores] = useState(5);
  const [codigoBusca, setCodigoBusca] = useState("");

  const [salaAtual, setSalaAtual] = useState<any>(null);
  const [jogadores, setJogadores] = useState<any[]>([]);
  const [jogadorAtualId, setJogadorAtualId] = useState<string | null>(null);

  const [status, setStatus] = useState("Conectando...");
  const [criando, setCriando] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);

  // MODO PREPARAÇÃO: o mestre monta o mapa antes de iniciar a aventura
  const [preparando, setPreparando] = useState(false);

  // IDENTIFICAR O MESTRE PELO ID DA CONTA
  const souMestre =
    !!usuario &&
    !!salaAtual &&
    salaAtual.master_user_id === usuario.id;

  // QUANTAS SALAS ESTA CONTA JÁ CRIOU
  const minhasSalasCount = usuario
    ? salas.filter((s) => s.master_user_id === usuario.id).length
    : 0;

  const limiteAtingido = minhasSalasCount >= LIMITE_SALAS;

  // o mapa aparece quando a aventura está em andamento ou quando o mestre está preparando
  const emPreparacao =
    souMestre && preparando && !!salaAtual && salaAtual.status !== "playing";

  const mostrarMapa =
    !!salaAtual && (salaAtual.status === "playing" || emPreparacao);

  // VERIFICAR LOGIN
  useEffect(() => {
    let ativo = true;

    supabase.auth.getSession().then(({ data }) => {
      if (ativo) {
        setUsuario(data.session?.user || null);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_evento, session) => {
        setUsuario(session?.user || null);
      }
    );

    return () => {
      ativo = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // CARREGAR OU CRIAR PERFIL
  useEffect(() => {
    if (!usuario) {
      setPerfil(null);
      setCarregandoPerfil(false);
      return;
    }

    let ativo = true;

    async function carregarPerfil() {
      setCarregandoPerfil(true);

      const { data, error } = await supabase
        .from("rpg_profiles")
        .select("*")
        .eq("id", usuario.id)
        .maybeSingle();

      if (error) {
        console.error("Erro ao carregar perfil:", error.message);
        setCarregandoPerfil(false);
        return;
      }

      if (data) {
        if (ativo) {
          setPerfil(data);
          setNomeMestre(data.player_name);
        }
      } else {
        const nome =
          usuario.user_metadata?.display_name ||
          usuario.email?.split("@")[0] ||
          "Aventureiro";

        const { data: novoPerfil, error: erroCriacao } = await supabase
          .from("rpg_profiles")
          .insert({
            id: usuario.id,
            player_name: nome,
            character_name: nome
          })
          .select()
          .single();

        if (erroCriacao) {
          console.error("Erro ao criar perfil:", erroCriacao.message);
        } else if (ativo) {
          setPerfil(novoPerfil);
          setNomeMestre(novoPerfil.player_name);
        }
      }

      if (ativo) setCarregandoPerfil(false);
    }

    carregarPerfil();

    return () => {
      ativo = false;
    };
  }, [usuario?.id]);

  // ATUALIZAR PERFIL
  async function atualizarPerfil() {
    if (!usuario) return;

    const { data, error } = await supabase
      .from("rpg_profiles")
      .select("*")
      .eq("id", usuario.id)
      .single();

    if (error) {
      alert("Erro ao atualizar perfil: " + error.message);
      return;
    }

    setPerfil(data);
  }

  // CARREGAR SALAS
  async function carregarSalas() {
    const { data, error } = await supabase
      .from("rpg_rooms")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setStatus("Erro: " + error.message);
      return;
    }

    setSalas(data || []);
    setStatus("Conectado ao banco");
  }

  // CARREGAR JOGADORES
  async function carregarJogadores(roomId: string) {
    const { data, error } = await supabase
      .from("rpg_players")
      .select("*")
      .eq("room_id", roomId);

    if (error) {
      console.error("Erro ao carregar jogadores:", error.message);
      return;
    }

    setJogadores(data || []);
  }

  // CARREGAR SALAS APÓS LOGIN
  useEffect(() => {
    if (usuario && perfil) {
      carregarSalas();
    }
  }, [usuario?.id, perfil?.id]);

  // ATUALIZAR A LISTA SEMPRE QUE ABRIR A TELA DE AVENTURAS
  useEffect(() => {
    if (usuario && perfil && mostrarAventuras) {
      carregarSalas();
    }
  }, [mostrarAventuras]);

  // CRIAR SALA
  async function criarSala() {
    if (!nomeSala.trim() || !nomeMestre.trim()) {
      alert("Preencha o nome da sala e do mestre!");
      return;
    }

    if (!usuario) return;

    setCriando(true);

    // CONFERIR O LIMITE DE SALAS DESTA CONTA (consulta direta ao banco)
    const { count: totalSalas, error: erroContagemSalas } = await supabase
      .from("rpg_rooms")
      .select("*", { count: "exact", head: true })
      .eq("master_user_id", usuario.id);

    if (erroContagemSalas) {
      alert("Erro ao verificar o limite de salas: " + erroContagemSalas.message);
      setCriando(false);
      return;
    }

    if ((totalSalas || 0) >= LIMITE_SALAS) {
      alert(
        "Você já tem " +
          LIMITE_SALAS +
          " salas. Exclua uma delas para criar outra."
      );
      await carregarSalas();
      setCriando(false);
      return;
    }

    const nomeDoMestre = nomeMestre.trim();

    const { data: sala, error } = await supabase
      .from("rpg_rooms")
      .insert({
        name: nomeSala.trim(),
        master_name: nomeDoMestre,
        master_user_id: usuario.id,
        max_players: maxJogadores,
        status: "waiting",
        world_data: {},
        default_attack_damage: 10,
        combat_enabled: true
      })
      .select()
      .single();

    if (error || !sala) {
      const mensagem = error?.message || "Sala não encontrada";

      if (mensagem.includes("LIMITE_SALAS")) {
        alert(
          "Você já tem " +
            LIMITE_SALAS +
            " salas. Exclua uma delas para criar outra."
        );
      } else {
        alert("Erro ao criar sala: " + mensagem);
      }

      setCriando(false);
      return;
    }

    const { data: jogador, error: erroEntrada } = await supabase
      .from("rpg_players")
      .insert({
        room_id: sala.id,
        user_id: usuario.id,
        player_name: nomeDoMestre,
        is_master: true,
        is_online: true,
        health: 100,
        max_health: 100,
        attack_damage: 10,
        is_defeated: false
      })
      .select()
      .single();

    if (erroEntrada || !jogador) {
      alert(
        "A sala foi criada, mas não foi possível entrar: " +
        (erroEntrada?.message || "Jogador não encontrado")
      );

      await carregarSalas();
      setCriando(false);
      return;
    }

    setJogadorAtualId(jogador.id);
    setSalaAtual(sala);

    // a sala nova começa direto no modo preparação, para o mestre montar o mapa
    setPreparando(true);

    await carregarJogadores(sala.id);

    setNomeSala("");

    await carregarSalas();
    setCriando(false);
  }

  // EXCLUIR SALA (só o dono; apaga também mapa, NPCs e jogadores da sala)
  async function excluirSala(sala: any) {
    if (!usuario || sala.master_user_id !== usuario.id) {
      alert("Só o mestre que criou a sala pode excluí-la.");
      return;
    }

    const confirmou = window.confirm(
      'Excluir a sala "' +
        sala.name +
        '"?\n\nO mapa, os NPCs e os jogadores dela serão apagados. Isso não pode ser desfeito.'
    );

    if (!confirmou) return;

    setExcluindoId(sala.id);

    // Limpa os dados ligados à sala (se o banco já tiver "on delete cascade", isso é só reforço)
    const tabelasFilhas = ["rpg_npcs", "rpg_maps", "rpg_players"];

    for (const tabela of tabelasFilhas) {
      const { error } = await supabase.from(tabela).delete().eq("room_id", sala.id);

      if (error) {
        console.warn("Aviso ao limpar " + tabela + ":", error.message);
      }
    }

    const { error } = await supabase
      .from("rpg_rooms")
      .delete()
      .eq("id", sala.id)
      .eq("master_user_id", usuario.id);

    if (error) {
      alert("Não foi possível excluir a sala: " + error.message);
      setExcluindoId(null);
      return;
    }

    setExcluindoId(null);
    await carregarSalas();
  }

  // ENTRAR EM UMA SALA
  // aceita um código vindo direto do perfil ("Abrir sala")
  async function entrarNaSala(codigoDireto?: string) {
    const codigo = (typeof codigoDireto === "string" ? codigoDireto : codigoBusca).trim();

    if (!codigo) {
      alert("Digite o código da sala!");
      return;
    }

    if (!usuario) return;

    setEntrando(true);

    const { data: sala, error } = await supabase
      .from("rpg_rooms")
      .select("*")
      .eq("room_code", codigo.toUpperCase())
      .maybeSingle();

    if (error || !sala) {
      alert("Sala não encontrada!");
      setEntrando(false);
      return;
    }

    // O MESTRE É IDENTIFICADO PELA CONTA
    const ehMestre = sala.master_user_id === usuario.id;

    if (!sala.master_user_id) {
      alert("Essa sala é antiga e ainda não possui o mestre vinculado à conta. Crie uma nova sala para testar.");
      setEntrando(false);
      return;
    }

    // VERIFICAR SE O JOGADOR JÁ ESTÁ NA SALA
    // (antes de checar se a aventura começou, para quem caiu poder voltar)
    const { data: jogadorExistente, error: erroExistente } = await supabase
      .from("rpg_players")
      .select("*")
      .eq("room_id", sala.id)
      .eq("user_id", usuario.id)
      .maybeSingle();

    if (erroExistente) {
      alert("Erro ao verificar jogador: " + erroExistente.message);
      setEntrando(false);
      return;
    }

    if (jogadorExistente) {
      const { error: erroOnline } = await supabase
        .from("rpg_players")
        .update({ is_online: true })
        .eq("id", jogadorExistente.id);

      if (erroOnline) {
        alert("Erro ao retornar à sala: " + erroOnline.message);
        setEntrando(false);
        return;
      }

      setJogadorAtualId(jogadorExistente.id);
      setSalaAtual(sala);

      await carregarJogadores(sala.id);
      setEntrando(false);
      return;
    }

    if (sala.status === "playing" && !ehMestre) {
      alert("Essa aventura já começou!");
      setEntrando(false);
      return;
    }

    // VERIFICAR VAGAS
    const { count, error: erroContagem } = await supabase
      .from("rpg_players")
      .select("*", { count: "exact", head: true })
      .eq("room_id", sala.id);

    if (erroContagem) {
      alert("Erro ao verificar vagas: " + erroContagem.message);
      setEntrando(false);
      return;
    }

    if (!ehMestre && (count || 0) >= sala.max_players) {
      alert("Essa sala está cheia!");
      setEntrando(false);
      return;
    }

    const nome = perfil.player_name;

    const { data: jogador, error: erroEntrada } = await supabase
      .from("rpg_players")
      .insert({
        room_id: sala.id,
        user_id: usuario.id,
        player_name: nome,
        is_master: ehMestre,
        is_online: true,
        health: 100,
        max_health: 100,
        attack_damage: sala.default_attack_damage || 10,
        is_defeated: false
      })
      .select()
      .single();

    if (erroEntrada || !jogador) {
      alert(
        "Erro ao entrar: " +
        (erroEntrada?.message || "Jogador não encontrado")
      );
      setEntrando(false);
      return;
    }

    setJogadorAtualId(jogador.id);
    setSalaAtual(sala);

    await carregarJogadores(sala.id);
    setEntrando(false);
  }

  // INICIAR AVENTURA
  async function iniciarAventura() {
    if (!salaAtual || !souMestre || iniciando) return;

    if (jogadores.length < 1) {
      alert("É necessário entrar na sala antes de iniciar!");
      return;
    }

    setIniciando(true);

    const { data, error } = await supabase
      .from("rpg_rooms")
      .update({ status: "playing" })
      .eq("id", salaAtual.id)
      .select()
      .single();

    if (error) {
      alert("Erro ao iniciar aventura: " + error.message);
    } else {
      setSalaAtual(data);
      setPreparando(false);
    }

    setIniciando(false);
  }

  // VOLTAR PARA ESPERA
  async function voltarParaEspera() {
    if (!salaAtual || !souMestre) return;

    const { data, error } = await supabase
      .from("rpg_rooms")
      .update({ status: "waiting" })
      .eq("id", salaAtual.id)
      .select()
      .single();

    if (error) {
      alert("Erro: " + error.message);
      return;
    }

    setSalaAtual(data);
    setPreparando(false);
  }

  // SAIR DA SALA (usada no lobby e dentro do mapa)
  async function sairDaSala() {
    if (jogadorAtualId) {
      await supabase
        .from("rpg_players")
        .update({ is_online: false })
        .eq("id", jogadorAtualId);
    }

    setSalaAtual(null);
    setJogadores([]);
    setJogadorAtualId(null);
    setPreparando(false);
    setMostrarAventuras(false);
  }

  // COPIAR CÓDIGO DE CONVITE
  async function copiarCodigo() {
    if (!salaAtual?.room_code) return;

    try {
      await navigator.clipboard.writeText(salaAtual.room_code);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      alert("Não foi possível copiar. Selecione o código e copie manualmente.");
    }
  }

  // TEMPO REAL
  useEffect(() => {
    if (!salaAtual) return;

    const roomId = salaAtual.id;

    const canalJogadores = supabase
      .channel("jogadores-" + roomId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rpg_players",
          filter: "room_id=eq." + roomId
        },
        () => carregarJogadores(roomId)
      )
      .subscribe();

    const canalSala = supabase
      .channel("sala-" + roomId)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rpg_rooms",
          filter: "id=eq." + roomId
        },
        (payload) => setSalaAtual(payload.new)
      )
      .subscribe();

    // SE O MESTRE EXCLUIR A SALA ENQUANTO ALGUÉM ESTÁ DENTRO
    const canalExclusao = supabase
      .channel("sala-excluida-" + roomId)
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "rpg_rooms"
        },
        (payload) => {
          if ((payload.old as any)?.id === roomId) {
            alert("Esta sala foi excluída pelo mestre.");
            setSalaAtual(null);
            setJogadores([]);
            setJogadorAtualId(null);
            setPreparando(false);
            setMostrarAventuras(false);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canalJogadores);
      supabase.removeChannel(canalSala);
      supabase.removeChannel(canalExclusao);
    };
  }, [salaAtual?.id]);

  // SAIR DA CONTA
  async function sairDaConta() {
    if (jogadorAtualId) {
      await supabase
        .from("rpg_players")
        .update({ is_online: false })
        .eq("id", jogadorAtualId);
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      alert("Erro ao sair: " + error.message);
      return;
    }

    setSalaAtual(null);
    setJogadores([]);
    setJogadorAtualId(null);
    setPreparando(false);
    setPerfil(null);
    setNomeMestre("");
    setMostrarAventuras(false);
  }

  // TELA DE LOGIN
  if (!usuario) {
    return (
      <Login
        aoEntrar={() => {
          supabase.auth.getSession().then(({ data }) => {
            setUsuario(data.session?.user || null);
          });
        }}
      />
    );
  }

  // CARREGAMENTO DO PERFIL
  if (carregandoPerfil || !perfil) {
    return <div className="loading-screen">Carregando seu perfil...</div>;
  }

  // PÁGINA INICIAL
  if (!salaAtual && !mostrarAventuras) {
    return (
      <Inicio
        perfil={perfil}
        aoAtualizar={atualizarPerfil}
        aoAventuras={() => setMostrarAventuras(true)}
        aoAbrirSala={(codigo) => entrarNaSala(codigo)}
        aoSalasMudaram={carregarSalas}
        aoSair={sairDaConta}
      />
    );
  }

  // TELA DE AVENTURAS E SALAS
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" />
          RPG World Studio
        </div>

        {!salaAtual && (
          <button
            className="btn"
            onClick={() => setMostrarAventuras(false)}
          >
            Voltar ao início
          </button>
        )}
      </header>

      {salaAtual ? (
        <div className="panel">
          <div className="lobby-head">
            <div>
              <h2>{salaAtual.name}</h2>
              <p className="muted">Mestre: {salaAtual.master_name}</p>
            </div>

            <div className="invite">
              <span className="muted">Código de convite</span>
              <span className="invite-code">{salaAtual.room_code}</span>
              <button className="btn btn-sm" onClick={copiarCodigo}>
                {copiado ? "Copiado!" : "Copiar código"}
              </button>
            </div>
          </div>

          <div className={salaAtual.status === "playing" ? "banner playing" : "banner"}>
            <h3>
              {salaAtual.status === "playing"
                ? "Aventura em andamento"
                : "Aguardando o mestre iniciar"}
            </h3>

            {souMestre && salaAtual.status !== "playing" && (
              <>
                <p className="muted" style={{ margin: "0 0 10px" }}>
                  Monte o mapa, os NPCs, baús e lojas antes de chamar os jogadores.
                  Eles só veem o mapa quando você iniciar a aventura.
                </p>

                <button
                  className="btn"
                  onClick={() => setPreparando(true)}
                >
                  🛠️ Preparar mapa
                </button>

                <button
                  className="btn btn-primary"
                  onClick={iniciarAventura}
                  disabled={iniciando}
                >
                  {iniciando ? "Iniciando..." : "Iniciar aventura"}
                </button>
              </>
            )}

            {souMestre && salaAtual.status === "playing" && (
              <button className="btn" onClick={voltarParaEspera}>
                Voltar para a espera
              </button>
            )}

            {!souMestre && salaAtual.status !== "playing" && (
              <p className="muted" style={{ margin: 0 }}>
                A tela do mapa abre sozinha quando a aventura começar.
              </p>
            )}
          </div>

          {mostrarMapa && (
            jogadorAtualId ? (
              <GameMap
                roomId={salaAtual.id}
                playerId={jogadorAtualId}
                aoSair={sairDaSala}
                aoVoltarEspera={souMestre ? voltarParaEspera : undefined}
                modoPreparacao={emPreparacao}
                aoVoltarLobby={() => setPreparando(false)}
                aoIniciar={iniciarAventura}
              />
            ) : (
              <p className="muted">Carregando personagem...</p>
            )
          )}

          <h3>Jogadores na sala ({jogadores.length}/{salaAtual.max_players})</h3>

          <div style={{ marginBottom: 20 }}>
            {jogadores.map((j) => (
              <div className="player-row" key={j.id}>
                <span className="avatar">
                  {(j.player_name || "?").charAt(0).toUpperCase()}
                </span>
                <span>{j.player_name}</span>
                {j.is_master && <span className="status status-wait">Mestre</span>}
                {j.is_online && <span className="status status-play">Online</span>}
              </div>
            ))}
          </div>

          <button className="btn btn-danger" onClick={sairDaSala}>
            Sair da sala
          </button>
        </div>
      ) : (
        <>
          <div className="columns">
            <div className="panel">
              <h2>Criar sala</h2>
              <p className="muted">Você será o mestre e recebe um código para convidar os jogadores.</p>
              <p className="muted">
                Você usou {minhasSalasCount} de {LIMITE_SALAS} salas.
                {limiteAtingido && " Exclua uma sala para criar outra."}
              </p>

              <label className="field">
                Nome da sala
                <input
                  placeholder="Ex: A cripta esquecida"
                  value={nomeSala}
                  onChange={(e) => setNomeSala(e.target.value)}
                />
              </label>

              <label className="field">
                Nome do mestre
                <input
                  placeholder="Como os jogadores vão te ver"
                  value={nomeMestre}
                  onChange={(e) => setNomeMestre(e.target.value)}
                />
              </label>

              <label className="field">
                Limite de jogadores
                <select
                  value={maxJogadores}
                  onChange={(e) => setMaxJogadores(Number(e.target.value))}
                >
                  {[2, 5, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} jogadores
                    </option>
                  ))}
                </select>
              </label>

              <button
                className="btn btn-primary"
                onClick={criarSala}
                disabled={criando || limiteAtingido}
              >
                {criando
                  ? "Criando..."
                  : limiteAtingido
                  ? "Limite de salas atingido"
                  : "Criar sala"}
              </button>
            </div>

            <div className="panel">
              <h2>Entrar em uma sala</h2>
              <p className="muted">Peça o código de convite ao mestre da aventura.</p>

              <label className="field">
                Código de convite
                <input
                  placeholder="Ex: A1B2C3"
                  value={codigoBusca}
                  onChange={(e) => setCodigoBusca(e.target.value.toUpperCase())}
                />
              </label>

              <p className="muted">
                Você entra como <strong>{perfil.player_name}</strong>.
              </p>

              <button
                className="btn btn-primary"
                onClick={() => entrarNaSala()}
                disabled={entrando}
              >
                {entrando ? "Entrando..." : "Entrar na sala"}
              </button>
            </div>
          </div>

          <h2 className="section-title">Salas disponíveis</h2>

          <div className="room-list">
            {salas.length === 0 && (
              <div className="empty">
                Nenhuma sala por aqui ainda. Crie a primeira e chame seus jogadores.
              </div>
            )}

            {salas.map((sala) => (
              <div key={sala.id} className="room-row">
                <div>
                  <strong>{sala.name}</strong>
                  <div className="room-meta">
                    Mestre: {sala.master_name} · até {sala.max_players} jogadores
                  </div>
                  {sala.master_user_id === usuario.id && (
                    <div className="room-meta">
                      Seu código: <strong>{sala.room_code}</strong>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    gap: 8
                  }}
                >
                  <span
                    className={
                      sala.status === "playing"
                        ? "status status-play"
                        : "status status-wait"
                    }
                  >
                    {sala.status === "playing" ? "Em andamento" : "Aguardando"}
                  </span>

                  {sala.master_user_id === usuario.id && (
                    <button
                      className="btn btn-sm btn-danger"
                      disabled={excluindoId === sala.id}
                      onClick={() => excluirSala(sala)}
                    >
                      {excluindoId === sala.id ? "Excluindo..." : "Excluir sala"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="muted" style={{ marginTop: 16 }}>{status}</p>

          <button className="btn" onClick={carregarSalas}>
            Atualizar salas
          </button>
        </>
      )}
    </div>
  );
}

export default App;
