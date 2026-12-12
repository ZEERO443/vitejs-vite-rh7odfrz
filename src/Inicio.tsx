import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const LIMITE_SALAS = 2;

type Props = {
  perfil: any;
  aoAtualizar: () => void | Promise<void>;
  aoAventuras: () => void;
  aoAbrirSala: (codigo: string) => void | Promise<void>;
  aoSair: () => void;
  aoSalasMudaram?: () => void | Promise<void>;
};

type MinhaSala = {
  id: string;
  name: string;
  room_code: string;
  status: string;
  max_players: number;
  created_at: string;
};

export default function Inicio({
  perfil,
  aoAtualizar,
  aoAventuras,
  aoAbrirSala,
  aoSair,
  aoSalasMudaram
}: Props) {
  const [nomeJogador, setNomeJogador] = useState(perfil.player_name || "");
  const [nomePersonagem, setNomePersonagem] = useState(perfil.character_name || "");
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);

  const [minhasSalas, setMinhasSalas] = useState<MinhaSala[]>([]);
  const [carregandoSalas, setCarregandoSalas] = useState(true);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  // SALAS CRIADAS POR ESTA CONTA
  useEffect(() => {
    let ativo = true;

    async function carregarMinhasSalas() {
      const { data, error } = await supabase
        .from("rpg_rooms")
        .select("id, name, room_code, status, max_players, created_at")
        .eq("master_user_id", perfil.id)
        .order("created_at", { ascending: false });

      if (!ativo) return;

      if (error) {
        console.error("Erro ao carregar suas salas:", error.message);
      } else {
        setMinhasSalas((data as MinhaSala[]) || []);
      }

      setCarregandoSalas(false);
    }

    carregarMinhasSalas();

    return () => {
      ativo = false;
    };
  }, [perfil.id]);

  async function abrirSala(codigo: string) {
    setAbrindo(codigo);
    await aoAbrirSala(codigo);
    setAbrindo(null);
  }

  // EXCLUIR SALA (só o dono; apaga também mapa, NPCs e jogadores da sala)
  async function excluirSala(sala: MinhaSala) {
    const confirmou = window.confirm(
      'Excluir a sala "' +
        sala.name +
        '"?\n\nO mapa, os NPCs e os jogadores dela serão apagados. Isso não pode ser desfeito.'
    );

    if (!confirmou) return;

    setExcluindo(sala.id);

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
      .eq("master_user_id", perfil.id);

    if (error) {
      alert("Não foi possível excluir a sala: " + error.message);
      setExcluindo(null);
      return;
    }

    setMinhasSalas((anteriores) => anteriores.filter((s) => s.id !== sala.id));
    setExcluindo(null);

    if (aoSalasMudaram) {
      await aoSalasMudaram();
    }
  }

  async function salvarPerfil() {
    if (!nomeJogador.trim()) {
      alert("Digite o seu nome de jogador.");
      return;
    }

    setSalvando(true);
    setSalvo(false);

    const { error } = await supabase
      .from("rpg_profiles")
      .update({
        player_name: nomeJogador.trim(),
        character_name: nomePersonagem.trim() || nomeJogador.trim()
      })
      .eq("id", perfil.id);

    if (error) {
      alert("Erro ao salvar perfil: " + error.message);
    } else {
      await aoAtualizar();
      setSalvo(true);
      setTimeout(() => setSalvo(false), 2000);
    }

    setSalvando(false);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" />
          RPG World Studio
        </div>

        <button className="btn" onClick={aoSair}>
          Sair da conta
        </button>
      </header>

      <div style={{ marginBottom: 30 }}>
        <h1 style={{ fontSize: "3rem", marginBottom: 8 }}>
          Bem-vindo, {perfil.player_name}
        </h1>
        <p className="muted" style={{ fontSize: "1.05rem", maxWidth: 520 }}>
          Crie uma mesa como mestre ou entre na aventura de um amigo com o código de convite.
        </p>

        <button
          className="btn btn-primary"
          style={{ padding: "14px 26px", fontSize: "1.05rem" }}
          onClick={aoAventuras}
        >
          Ir para as aventuras
        </button>
      </div>

      <div className="panel" style={{ maxWidth: 460 }}>
        <h2>Seu perfil</h2>

        <label className="field">
          Nome de jogador
          <input
            value={nomeJogador}
            onChange={(e) => setNomeJogador(e.target.value)}
            placeholder="Como os outros vão te ver"
          />
        </label>

        <label className="field">
          Nome do personagem
          <input
            value={nomePersonagem}
            onChange={(e) => setNomePersonagem(e.target.value)}
            placeholder="Ex: Thorin, o Andarilho"
          />
        </label>

        <button className="btn btn-primary" onClick={salvarPerfil} disabled={salvando}>
          {salvando ? "Salvando..." : salvo ? "Perfil salvo!" : "Salvar perfil"}
        </button>
      </div>

      <div className="panel" style={{ maxWidth: 460, marginTop: 24 }}>
        <h2>Minhas salas</h2>
        <p className="muted">
          As aventuras que você criou como mestre.
          {!carregandoSalas && (
            <> Você usou {minhasSalas.length} de {LIMITE_SALAS} salas.</>
          )}
        </p>

        {carregandoSalas && <p className="muted">Carregando suas salas...</p>}

        {!carregandoSalas && minhasSalas.length === 0 && (
          <div className="empty">
            Você ainda não criou nenhuma sala. Vá para as aventuras e crie a primeira.
          </div>
        )}

        <div className="room-list">
          {minhasSalas.map((sala) => (
            <div key={sala.id} className="room-row">
              <div>
                <strong>{sala.name}</strong>
                <div className="room-meta">
                  Código: <strong>{sala.room_code}</strong>
                </div>
                <div className="room-meta">
                  Até {sala.max_players} jogadores · criada em{" "}
                  {new Date(sala.created_at).toLocaleDateString("pt-BR")}
                </div>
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

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn btn-sm"
                    disabled={abrindo === sala.room_code || excluindo === sala.id}
                    onClick={() => abrirSala(sala.room_code)}
                  >
                    {abrindo === sala.room_code ? "Abrindo..." : "Abrir sala"}
                  </button>

                  <button
                    className="btn btn-sm btn-danger"
                    disabled={excluindo === sala.id}
                    onClick={() => excluirSala(sala)}
                  >
                    {excluindo === sala.id ? "Excluindo..." : "Excluir"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
