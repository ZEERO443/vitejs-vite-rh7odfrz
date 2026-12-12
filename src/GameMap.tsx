import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { PainelItensMestre, InventarioJogador } from "./Itens";
import { PainelBausMestre, ConteudoBau } from "./Baus";
import type { Bau } from "./Baus";
import { PainelLojasMestre, ConteudoLoja, IconeLoja, RAIO_LOJA } from "./Lojas";
import type { Loja } from "./Lojas";
import { PainelDinheiroMestre, DinheiroDoBau } from "./Dinheiro";
import { PainelEspectarMestre } from "./Espectar";

type Props = {
  roomId: string;
  playerId: string;
  aoSair?: () => void;
  aoVoltarEspera?: () => void;
  // modo preparação: o mestre monta o mapa antes dos jogadores entrarem
  modoPreparacao?: boolean;
  aoVoltarLobby?: () => void;
  aoIniciar?: () => void;
};

type Jogador = {
  id: string;
  player_name: string;
  position_x: number;
  position_y: number;
  character_data: any;
  is_master: boolean;
  gold?: number;
  health: number;
  max_health: number;
  is_defeated: boolean;
};

type NPC = {
  id: string;
  room_id: string;
  name: string;
  image_url: string | null;
  health: number;
  max_health: number;
  attack_damage: number;
  position_x: number;
  position_y: number;
  is_defeated: boolean;
  dialogues: string[];
  current_dialogue: string | null;
};

type Alvo = {
  tipo: "npc" | "player";
  id: string;
};

// os status ficam salvos em rpg_players.character_data.attributes
type ChaveStatus = "forca" | "velocidade" | "pontaria" | "inteligencia";

type HabilidadeRolada = {
  stat: ChaveStatus;
  die: number;
  roll: number;
  stat_value: number;
  bonus: number;
};

type ResultadoAtaque = {
  attacker_name: string;
  target_name: string;
  attack_die: number;
  attack_roll: number;
  abilities: HabilidadeRolada[];
  total_bonus: number;
  total: number;
  outcome: "miss" | "graze" | "normal" | "critical";
  damage: number;
  health: number;
  max_health: number;
  defeated: boolean;
};

type EscolhaHabilidade = {
  ativa: boolean;
  dado: number;
};

type RegistroRolagem = {
  id: number;
  total: number;
  texto: string;
};

// TESTE DE AÇÃO (pular a janela, arrombar a porta...): dado + bônus de um status
type ResultadoTeste = {
  nome: string;
  acao: string;
  statNome: string;
  statValor: number;
  die: number;
  roll: number;
  bonus: number;
  total: number;
  dif: number;
  outcome: "success" | "fail" | "crit" | "critfail" | "open";
};

const STATUS_MIN = 1;
const STATUS_MAX = 21;

const DADOS_PERMITIDOS = [4, 6, 8, 10, 12, 20];

const STATUS_INFO: { chave: ChaveStatus; nome: string; icone: string; dica: string }[] = [
  { chave: "forca", nome: "Força", icone: "💪", dica: "Soma bônus no ataque quando você a rola" },
  { chave: "velocidade", nome: "Velocidade", icone: "⚡", dica: "Soma bônus no ataque quando você a rola" },
  { chave: "pontaria", nome: "Pontaria", icone: "🎯", dica: "Soma bônus no ataque quando você a rola" },
  { chave: "inteligencia", nome: "Inteligência", icone: "🧠", dica: "Soma bônus no ataque quando você a rola" }
];

function nomeStatus(chave: string) {
  return STATUS_INFO.find((s) => s.chave === chave)?.nome || chave;
}

function iconeStatus(chave: string) {
  return STATUS_INFO.find((s) => s.chave === chave)?.icone || "🎲";
}

// texto do resultado final de um ataque, mostrado para todos
function textoRolagem(d: ResultadoAtaque) {
  const bonus = d.total_bonus > 0 ? ` + ${d.total_bonus}` : "";
  const desfecho =
    d.outcome === "critical"
      ? "CRÍTICO!"
      : d.outcome === "graze"
        ? "raspão"
        : d.outcome === "miss"
          ? "errou"
          : "acertou";

  let texto =
    `⚔️ ${d.attacker_name} rolou D${d.attack_die}: ${d.attack_roll}${bonus} = ${d.total} → ${desfecho}`;

  texto += d.damage > 0
    ? ` · ${vida(d.damage)} de dano em ${d.target_name}`
    : ` · alvo: ${d.target_name}`;

  if (d.defeated) texto += " ☠️ derrotado";

  return texto;
}

// tamanho do mundo sem mapa personalizado
const LARGURA_PADRAO = 2400;
const ALTURA_PADRAO = 1800;

// com mapa personalizado, o lado maior da imagem vira este tamanho e o outro lado segue a proporção
const LADO_MAIOR_MUNDO = 2400;

// tamanho do ícone da loja (players e NPCs têm cerca de 42px)
const TAMANHO_ICONE_LOJA = 60;

// teste de ação: o bônus do status é (status ÷ DIVISOR). Mude o 2 para deixar o status mais forte ou mais fraco
const DIVISOR_STATUS_TESTE = 2;

const DIFICULDADES_TESTE: { valor: number; nome: string }[] = [
  { valor: 0, nome: "Sem dificuldade (o mestre decide)" },
  { valor: 8, nome: "Fácil (8)" },
  { valor: 12, nome: "Média (12)" },
  { valor: 16, nome: "Difícil (16)" },
  { valor: 20, nome: "Muito difícil (20)" }
];

const DICA_STATUS_TESTE: Record<string, string> = {
  forca: "Ex.: arrombar, empurrar, levantar peso",
  velocidade: "Ex.: pular a janela, correr, esquivar",
  pontaria: "Ex.: mirar, arremessar, acertar de longe",
  inteligencia: "Ex.: decifrar, lembrar, achar pistas",
  nenhum: "Ação decidida só pela sorte"
};

// texto do resultado de um teste de ação, mostrado para todos
function textoTeste(t: ResultadoTeste) {
  const bonus = t.bonus > 0 ? ` + ${t.bonus} (${t.statNome})` : "";

  const desfecho =
    t.outcome === "crit"
      ? "CRÍTICO!"
      : t.outcome === "critfail"
        ? "FALHA CRÍTICA!"
        : t.outcome === "success"
          ? "sucesso"
          : t.outcome === "fail"
            ? "falhou"
            : "o mestre decide";

  const alvo = t.dif > 0 ? ` (dificuldade ${t.dif})` : "";
  const acao = t.acao ? ` "${t.acao}"` : "";

  return `🎲 ${t.nome} tentou${acao}: D${t.die} ${t.roll}${bonus} = ${t.total}${alvo} → ${desfecho}`;
}

// abas do painel do mestre
const ABAS_MESTRE: { id: string; icone: string; nome: string }[] = [
  { id: "mapa", icone: "🗺️", nome: "Mapa" },
  { id: "npcs", icone: "👹", nome: "NPCs" },
  { id: "jogadores", icone: "👥", nome: "Jogadores" },
  { id: "itens", icone: "🎁", nome: "Itens" },
  { id: "baus", icone: "🧰", nome: "Baús" },
  { id: "lojas", icone: "🏪", nome: "Lojas" }
];

// mostra no máximo uma casa decimal e esconde o ".0" (7.5, 7, 0.3)
function vida(n: number | string | null | undefined) {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return String(v);
}

function porcentagemVida(atual: number, maximo: number) {
  return Math.max(0, Math.min(100, (atual / (maximo || 1)) * 100));
}

function corVida(pct: number) {
  if (pct > 50) return "#58d6a0";
  if (pct > 25) return "#e6b64c";
  return "#e0566a";
}

function BarraVida({ atual, maximo }: { atual: number; maximo: number }) {
  const pct = porcentagemVida(atual, maximo);
  return (
    <div className="hp">
      <div
        className="hp-fill"
        style={{ width: pct + "%", background: corVida(pct) }}
      />
    </div>
  );
}

// centro do menu radial, sem deixar o menu sair do mundo
function centroRadial(x: number, y: number, largura: number, altura: number) {
  return {
    x: Math.max(105, Math.min(largura - 105, x + 21)),
    y: Math.max(105, Math.min(altura - 105, y + 21))
  };
}

export default function GameMap({
  roomId,
  playerId,
  aoSair,
  aoVoltarEspera,
  modoPreparacao,
  aoVoltarLobby,
  aoIniciar
}: Props) {
  const [jogadores, setJogadores] = useState<Jogador[]>([]);
  const [npcs, setNpcs] = useState<NPC[]>([]);
  const [baus, setBaus] = useState<Bau[]>([]);
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [souMestre, setSouMestre] = useState(false);
  const [painelMestre, setPainelMestre] = useState(!!modoPreparacao);
  const [abaMestre, setAbaMestre] = useState("mapa");

  // teste de ação
  const [testeAcao, setTesteAcao] = useState("");
  const [testeStat, setTesteStat] = useState<ChaveStatus | "nenhum">("velocidade");
  const [testeDado, setTesteDado] = useState(20);
  const [testeDif, setTesteDif] = useState(0);
  const [testeRolando, setTesteRolando] = useState(false);
  const [testeResultado, setTesteResultado] = useState<ResultadoTeste | null>(null);

  const [nomeNPC, setNomeNPC] = useState("");
  const [imagemNPC, setImagemNPC] = useState("");
  const [vidaNPC, setVidaNPC] = useState("100");
  const [danoNPC, setDanoNPC] = useState("10");
  const [editandoNPC, setEditandoNPC] = useState<string | null>(null);

  const [danoPadrao, setDanoPadrao] = useState("10");
  const [combateAtivo, setCombateAtivo] = useState(true);

  const [menuAberto, setMenuAberto] = useState(false);
  const [acao, setAcao] = useState("");
  const [urlFoto, setUrlFoto] = useState("");
  const [resultado, setResultado] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [posicoes, setPosicoes] = useState<Record<string, { x: number; y: number }>>({});
  const [npcSelecionado, setNpcSelecionado] = useState<string | null>(null);

  // menu em volta do NPC (só o mestre) e fala do NPC (para o jogador)
  const [npcMenu, setNpcMenu] = useState<string | null>(null);
  const [npcFalando, setNpcFalando] = useState<string | null>(null);
  const [conversaNpc, setConversaNpc] = useState<{ nome: string; fala: string } | null>(null);

  // baús
  const [bauAberto, setBauAberto] = useState<string | null>(null);
  const [bauSelecionado, setBauSelecionado] = useState<string | null>(null);

  // lojas
  const [lojaAberta, setLojaAberta] = useState<string | null>(null);
  const [lojaSelecionada, setLojaSelecionada] = useState<string | null>(null);

  // resultado final dos ataques, visível para todos
  const [registros, setRegistros] = useState<RegistroRolagem[]>([]);
  const [logAberto, setLogAberto] = useState(false);
  const [avisoRolagem, setAvisoRolagem] = useState<RegistroRolagem | null>(null);
  const canalRolagemRef = useRef<any>(null);

  // mestre: jogador escolhido para teleportar (o próximo clique no mapa é o destino)
  const [teleportandoId, setTeleportandoId] = useState<string | null>(null);
  const timerAviso = useRef<number | null>(null);

  const [alvoSelecionado, setAlvoSelecionado] = useState<Alvo | null>(null);
  const [npcAtacante, setNpcAtacante] = useState<string | null>(null);

  const [npcEditandoFalas, setNpcEditandoFalas] = useState<string | null>(null);
  const [textoFalas, setTextoFalas] = useState("");

  // COMBATE: escolhas do jogador e andamento da animação
  const [escolhas, setEscolhas] = useState<Record<ChaveStatus, EscolhaHabilidade>>({
    forca: { ativa: false, dado: 20 },
    velocidade: { ativa: false, dado: 20 },
    pontaria: { ativa: false, dado: 20 },
    inteligencia: { ativa: false, dado: 20 }
  });
  const [dadoAtaque, setDadoAtaque] = useState(20);
  const [atacando, setAtacando] = useState(false);
  const [dadoGirando, setDadoGirando] = useState(false);
  const [resultadoAtaque, setResultadoAtaque] = useState<ResultadoAtaque | null>(null);
  const [revelados, setRevelados] = useState(0);
  const [valorDadoMostrado, setValorDadoMostrado] = useState<number | null>(null);
  const [rotuloDado, setRotuloDado] = useState("");

  const [pontosSala, setPontosSala] = useState(10);
  const [pontosSalaTexto, setPontosSalaTexto] = useState("10");
  const [stats, setStats] = useState<Record<ChaveStatus, number>>({
    forca: 1,
    velocidade: 1,
    pontaria: 1,
    inteligencia: 1
  });

  // CÂMERA E ZOOM
  const [camera, setCamera] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [mapaImagem, setMapaImagem] = useState("");
  const [mundo, setMundo] = useState({ largura: LARGURA_PADRAO, altura: ALTURA_PADRAO });
  const [enviandoMapa, setEnviandoMapa] = useState(false);

  const mapaRef = useRef<HTMLDivElement>(null);
  const animacoes = useRef<Record<string, number>>({});
  // último destino conhecido de cada personagem (para sincronizar o movimento)
  const destinos = useRef<Record<string, { x: number; y: number }>>({});
  // quando este navegador moveu algo pela última vez (para ignorar o "eco" do banco)
  const movidoLocal = useRef<Record<string, number>>({});

  const arrastoCamera = useRef({
    ativo: false,
    inicioX: 0,
    inicioY: 0,
    cameraX: 0,
    cameraY: 0,
    moveu: false
  });

  const ignorarProximoClique = useRef(false);
  const ponteiros = useRef<Map<number, { x: number; y: number }>>(new Map());
  const distanciaPinch = useRef<number | null>(null);
  const zoomPinchInicial = useRef(1);

  const meuJogador = jogadores.find((j) => j.id === playerId);
  const minhaPosicao = posicoes[playerId] || { x: 250, y: 200 };

  const pontosUsados =
    stats.forca - 1 + (stats.velocidade - 1) + (stats.pontaria - 1) + (stats.inteligencia - 1);

  // o atacante é um NPC quando o mestre escolheu "Atacar" no menu do NPC
  const atorEhNpc = !!npcAtacante && souMestre;

  const bauAtual = baus.find((b) => b.id === bauAberto) || null;
  const npcDoMenu = npcs.find((n) => n.id === npcMenu) || null;
  const npcDasFalas = npcs.find((n) => n.id === npcFalando) || null;
  const lojaAtual = lojas.find((l) => l.id === lojaAberta) || null;

  // o jogador só entra na loja se estiver perto do ícone
  function pertoDaLoja(loja: Loja) {
    const pos = posicoes[playerId] || minhaPosicao;
    return (
      Math.hypot(pos.x - Number(loja.position_x), pos.y - Number(loja.position_y)) <= RAIO_LOJA
    );
  }

  function statDoJogador(chave: ChaveStatus) {
    const valor = Number(meuJogador?.character_data?.attributes?.[chave]);
    return Number.isInteger(valor) ? valor : 0;
  }

  useEffect(() => {
    if (acao === "personalizar" && meuJogador) {
      const atributos = meuJogador.character_data?.attributes || {};

      const ler = (valor: any) => {
        const n = Number(valor);
        return Number.isInteger(n)
          ? Math.min(STATUS_MAX, Math.max(STATUS_MIN, n))
          : STATUS_MIN;
      };

      setStats({
        forca: ler(atributos.forca),
        velocidade: ler(atributos.velocidade),
        pontaria: ler(atributos.pontaria),
        inteligencia: ler(atributos.inteligencia)
      });
    }
  }, [acao]);

  // fecha o baú se ele foi excluído (ou ocultado, para quem não é mestre)
  useEffect(() => {
    if (!bauAberto) return;

    const bau = baus.find((b) => b.id === bauAberto);

    if (!bau || (bau.is_hidden && !souMestre)) {
      setBauAberto(null);
      if (acao === "bau") setAcao("");
    }
  }, [baus, bauAberto, souMestre]);

  // fecha a loja se foi excluída, se ficou fechada ou se o jogador se afastou
  useEffect(() => {
    if (!lojaAberta) return;

    const loja = lojas.find((l) => l.id === lojaAberta);

    const deveFechar =
      !loja ||
      (!souMestre && (loja.is_hidden || !pertoDaLoja(loja)));

    if (deveFechar) {
      setLojaAberta(null);
      if (acao === "loja") setAcao("");
    }
  }, [lojas, lojaAberta, souMestre, posicoes]);

  function alterarStatus(chave: ChaveStatus, delta: number) {
    setStats((atual) => {
      const novo = atual[chave] + delta;
      if (novo < STATUS_MIN || novo > STATUS_MAX) return atual;

      const gastos =
        atual.forca - 1 + (atual.velocidade - 1) +
        (atual.pontaria - 1) + (atual.inteligencia - 1);

      // aumentar só se couber nos pontos liberados; diminuir sempre pode
      if (delta > 0 && gastos + delta > pontosSala) return atual;

      return { ...atual, [chave]: novo };
    });
  }

  async function salvarStatus() {
    if (!meuJogador) return;

    setSalvando(true);

    const { error } = await supabase.from("rpg_players")
      .update({
        character_data: {
          ...(meuJogador.character_data || {}),
          attributes: stats
        }
      })
      .eq("id", playerId)
      .eq("room_id", roomId);

    if (error) {
      alert("Erro ao salvar status: " + error.message);
    } else {
      alert("Status salvos!");
      await carregarJogadores();
    }

    setSalvando(false);
  }

  // ESCOLHAS DE COMBATE
  function alternarHabilidade(chave: ChaveStatus) {
    setEscolhas((atual) => ({
      ...atual,
      [chave]: { ...atual[chave], ativa: !atual[chave].ativa }
    }));
  }

  function trocarDadoHabilidade(chave: ChaveStatus, dado: number) {
    setEscolhas((atual) => ({
      ...atual,
      [chave]: { ...atual[chave], dado }
    }));
  }

  const centroMenu = centroRadial(minhaPosicao.x, minhaPosicao.y, mundo.largura, mundo.altura);
  const centroMenuX = centroMenu.x;
  const centroMenuY = centroMenu.y;

  // chega para TODOS quando o mestre teleporta alguém: o personagem aparece no destino na hora
  function receberTeleporte(dados: { id: string; x: number; y: number }) {
    if (animacoes.current[dados.id]) {
      cancelAnimationFrame(animacoes.current[dados.id]);
      delete animacoes.current[dados.id];
    }

    destinos.current[dados.id] = { x: dados.x, y: dados.y };

    setPosicoes((anteriores) => ({
      ...anteriores,
      [dados.id]: { x: dados.x, y: dados.y }
    }));
  }

  // chega para TODOS (inclusive quem atacou) quando um ataque termina
  function receberAtaque(dado: ResultadoAtaque) {
    const registro: RegistroRolagem = {
      id: Date.now() + Math.random(),
      total: dado.total,
      texto: textoRolagem(dado)
    };

    setRegistros((anteriores) => [...anteriores.slice(-29), registro]);
    setAvisoRolagem(registro);

    if (timerAviso.current) window.clearTimeout(timerAviso.current);
    timerAviso.current = window.setTimeout(() => setAvisoRolagem(null), 5000);
  }

  // chega para TODOS quando alguém faz um teste de ação
  function receberTeste(teste: ResultadoTeste) {
    const registro: RegistroRolagem = {
      id: Date.now() + Math.random(),
      total: teste.total,
      texto: textoTeste(teste)
    };

    setRegistros((anteriores) => [...anteriores.slice(-29), registro]);
    setAvisoRolagem(registro);

    if (timerAviso.current) window.clearTimeout(timerAviso.current);
    timerAviso.current = window.setTimeout(() => setAvisoRolagem(null), 5000);
  }

  async function carregarJogadores() {
    const { data, error } = await supabase
      .from("rpg_players")
      .select("*")
      .eq("room_id", roomId);

    if (!error) setJogadores(data || []);
    else console.error(error.message);
  }

  async function carregarNPCs() {
    const { data, error } = await supabase
      .from("rpg_npcs")
      .select("*")
      .eq("room_id", roomId);

    if (!error) setNpcs(data || []);
    else console.error("Erro ao carregar NPCs:", error.message);
  }

  async function carregarBaus() {
    const { data, error } = await supabase
      .from("rpg_chests")
      .select("*")
      .eq("room_id", roomId);

    if (!error) setBaus((data as Bau[]) || []);
    else console.error("Erro ao carregar baús:", error.message);
  }

  async function carregarLojas() {
    const { data, error } = await supabase
      .from("rpg_shops")
      .select("*")
      .eq("room_id", roomId);

    if (!error) setLojas((data as Loja[]) || []);
    else console.error("Erro ao carregar lojas:", error.message);
  }

  async function carregarConfiguracao() {
    const { data, error } = await supabase
      .from("rpg_rooms")
      .select("master_user_id, default_attack_damage, combat_enabled, world_data, stat_points")
      .eq("id", roomId)
      .maybeSingle();

    if (error || !data) return;

    const { data: authData } = await supabase.auth.getUser();

    setSouMestre(
      !!authData.user && data.master_user_id === authData.user.id
    );

    setDanoPadrao(String(data.default_attack_damage ?? 10));
    setCombateAtivo(data.combat_enabled ?? true);
    setPontosSala(data.stat_points ?? 10);
    setPontosSalaTexto(String(data.stat_points ?? 10));

    const mundo = data.world_data || {};
    setMapaImagem(mundo.map_image_url || "");
  }

  useEffect(() => {
    carregarJogadores();
    carregarNPCs();
    carregarBaus();
    carregarLojas();
    carregarConfiguracao();

    // rede de segurança: atualiza a cada 3 segundos mesmo se o Realtime falhar
    const intervalo = setInterval(() => {
      carregarJogadores();
      carregarNPCs();
      carregarBaus();
      carregarLojas();
    }, 3000);

    const canalJogadores = supabase
      .channel("mapa-jogadores-" + roomId)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "rpg_players",
        filter: "room_id=eq." + roomId
      }, carregarJogadores)
      .subscribe();

    const canalNPCs = supabase
      .channel("mapa-npcs-" + roomId)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "rpg_npcs",
        filter: "room_id=eq." + roomId
      }, carregarNPCs)
      .subscribe();

    const canalBaus = supabase
      .channel("mapa-baus-" + roomId)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "rpg_chests",
        filter: "room_id=eq." + roomId
      }, carregarBaus)
      .subscribe();

    const canalRolagens = supabase
      .channel("mapa-rolagens-" + roomId, {
        config: { broadcast: { self: true } }
      })
      .on("broadcast", { event: "ataque" }, ({ payload }) => {
        receberAtaque(payload as ResultadoAtaque);
      })
      .on("broadcast", { event: "teleporte" }, ({ payload }) => {
        receberTeleporte(payload as { id: string; x: number; y: number });
      })
      .on("broadcast", { event: "teste" }, ({ payload }) => {
        receberTeste(payload as ResultadoTeste);
      })
      .subscribe();

    canalRolagemRef.current = canalRolagens;

    const canalSala = supabase
      .channel("mapa-sala-" + roomId)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "rpg_rooms",
        filter: "id=eq." + roomId
      }, (payload) => {
        const mundo = (payload.new as any).world_data || {};
        const novosPontos = (payload.new as any).stat_points ?? 10;
        setPontosSala(novosPontos);
        setPontosSalaTexto(String(novosPontos));
        setMapaImagem(mundo.map_image_url || "");
      })
      .subscribe();

    return () => {
      clearInterval(intervalo);
      supabase.removeChannel(canalJogadores);
      supabase.removeChannel(canalNPCs);
      supabase.removeChannel(canalBaus);
      supabase.removeChannel(canalSala);
      supabase.removeChannel(canalRolagens);
      canalRolagemRef.current = null;
      if (timerAviso.current) window.clearTimeout(timerAviso.current);
      Object.values(animacoes.current).forEach(cancelAnimationFrame);
    };
  }, [roomId]);

  // POSIÇÃO INICIAL DE QUEM AINDA NÃO ESTÁ NO MAPA
  useEffect(() => {
    setPosicoes((anteriores) => {
      const novas = { ...anteriores };

      jogadores.forEach((j, index) => {
        if (!novas[j.id]) {
          novas[j.id] = {
            x: Number(j.position_x) || (j.id === playerId ? 250 : 40 + index * 65),
            y: Number(j.position_y) || (j.id === playerId ? 200 : 40 + index * 45)
          };
        }
      });

      npcs.forEach((npc) => {
        const chave = "npc-" + npc.id;
        if (!novas[chave]) {
          novas[chave] = {
            x: Number(npc.position_x) || 100,
            y: Number(npc.position_y) || 100
          };
        }
      });

      return novas;
    });
  }, [jogadores, npcs, playerId]);

  // SINCRONIZAR MOVIMENTO DE OUTROS JOGADORES E NPCs
  function sincronizar(chave: string, x: number, y: number) {
    // ignora o "eco" de algo que este navegador acabou de mover
    if (Date.now() - (movidoLocal.current[chave] || 0) < 2500) return;

    const anterior = destinos.current[chave];

    if (!anterior) {
      destinos.current[chave] = { x, y };
      return;
    }

    if (Math.abs(anterior.x - x) > 1 || Math.abs(anterior.y - y) > 1) {
      destinos.current[chave] = { x, y };
      andar(chave, x, y);
    }
  }

  useEffect(() => {
    jogadores.forEach((j) => {
      sincronizar(j.id, Number(j.position_x) || 0, Number(j.position_y) || 0);
    });

    npcs.forEach((npc) => {
      sincronizar("npc-" + npc.id, Number(npc.position_x) || 0, Number(npc.position_y) || 0);
    });
  }, [jogadores, npcs]);

  // O MUNDO SEGUE A PROPORÇÃO DA IMAGEM DO MAPA (sem esticar nem achatar)
  useEffect(() => {
    if (!mapaImagem) {
      setMundo({ largura: LARGURA_PADRAO, altura: ALTURA_PADRAO });
      return;
    }

    let ativo = true;
    const imagem = new Image();

    imagem.onload = () => {
      if (!ativo) return;

      const larguraReal = imagem.naturalWidth || LARGURA_PADRAO;
      const alturaReal = imagem.naturalHeight || ALTURA_PADRAO;
      const escala = LADO_MAIOR_MUNDO / Math.max(larguraReal, alturaReal);

      setMundo({
        largura: Math.round(larguraReal * escala),
        altura: Math.round(alturaReal * escala)
      });
    };

    imagem.onerror = () => {
      if (ativo) setMundo({ largura: LARGURA_PADRAO, altura: ALTURA_PADRAO });
    };

    imagem.src = mapaImagem;

    return () => {
      ativo = false;
    };
  }, [mapaImagem]);

  // ZOOM COM LIMITES
  function alterarZoom(valor: number) {
    setZoom((atual) => Math.max(0.35, Math.min(3, atual + valor)));
  }

  // ZOOM PELO MOUSE
  function zoomMouse(e: React.WheelEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const novoZoom = Math.max(
      0.35,
      Math.min(3, zoom + (e.deltaY < 0 ? 0.1 : -0.1))
    );

    const proporcao = novoZoom / zoom;

    setCamera((atual) => ({
      x: mouseX - (mouseX - atual.x) * proporcao,
      y: mouseY - (mouseY - atual.y) * proporcao
    }));

    setZoom(novoZoom);
  }

  // INÍCIO DO ARRASTO
  function iniciarArrastoCamera(e: React.PointerEvent<HTMLDivElement>) {
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (ponteiros.current.size === 2) {
      const pontos = Array.from(ponteiros.current.values());
      distanciaPinch.current = Math.hypot(
        pontos[1].x - pontos[0].x,
        pontos[1].y - pontos[0].y
      );
      zoomPinchInicial.current = zoom;
      arrastoCamera.current.ativo = false;
      return;
    }

    if (e.button !== 0 && e.pointerType === "mouse") return;

    const alvo = e.target as HTMLElement;

    if (
      alvo.closest("button") ||
      alvo.closest("input") ||
      alvo.closest("textarea") ||
      alvo.closest("[data-personagem='true']")
    ) {
      return;
    }

    arrastoCamera.current = {
      ativo: true,
      inicioX: e.clientX,
      inicioY: e.clientY,
      cameraX: camera.x,
      cameraY: camera.y,
      moveu: false
    };

    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moverCamera(e: React.PointerEvent<HTMLDivElement>) {
    if (ponteiros.current.has(e.pointerId)) {
      ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // PINÇA NO CELULAR
    if (ponteiros.current.size >= 2 && distanciaPinch.current !== null) {
      const pontos = Array.from(ponteiros.current.values());

      const distanciaAtual = Math.hypot(
        pontos[1].x - pontos[0].x,
        pontos[1].y - pontos[0].y
      );

      const diferenca = distanciaAtual / distanciaPinch.current;
      setZoom(Math.max(0.35, Math.min(3, zoomPinchInicial.current * diferenca)));
      return;
    }

    if (!arrastoCamera.current.ativo) return;

    const diferencaX = e.clientX - arrastoCamera.current.inicioX;
    const diferencaY = e.clientY - arrastoCamera.current.inicioY;

    if (Math.abs(diferencaX) > 3 || Math.abs(diferencaY) > 3) {
      arrastoCamera.current.moveu = true;
    }

    setCamera({
      x: arrastoCamera.current.cameraX + diferencaX,
      y: arrastoCamera.current.cameraY + diferencaY
    });
  }

  function finalizarArrastoCamera(e: React.PointerEvent<HTMLDivElement>) {
    ponteiros.current.delete(e.pointerId);

    if (ponteiros.current.size < 2) {
      distanciaPinch.current = null;
    }

    if (!arrastoCamera.current.ativo) return;

    if (arrastoCamera.current.moveu) {
      ignorarProximoClique.current = true;
      setTimeout(() => {
        ignorarProximoClique.current = false;
      }, 150);
    }

    arrastoCamera.current.ativo = false;
  }

  // ENVIAR MAPA PERSONALIZADO
  async function enviarMapa(arquivo: File) {
    if (!souMestre) return;

    const tiposPermitidos = ["image/png", "image/jpeg", "image/webp"];

    if (!tiposPermitidos.includes(arquivo.type)) {
      alert("Use uma imagem PNG, JPG ou WEBP.");
      return;
    }

    if (arquivo.size > 10 * 1024 * 1024) {
      alert("O mapa deve ter no máximo 10 MB.");
      return;
    }

    setEnviandoMapa(true);

    const nomeArquivo = arquivo.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const caminho = `${roomId}/mapas/${Date.now()}-${nomeArquivo}`;

    const { error: erroUpload } = await supabase.storage
      .from("personagens")
      .upload(caminho, arquivo, {
        contentType: arquivo.type,
        upsert: false
      });

    if (erroUpload) {
      alert("Erro ao enviar mapa: " + erroUpload.message);
      setEnviandoMapa(false);
      return;
    }

    const { data: urlData } = supabase.storage
      .from("personagens")
      .getPublicUrl(caminho);

    const { data: sala, error: erroSala } = await supabase
      .from("rpg_rooms")
      .select("world_data")
      .eq("id", roomId)
      .single();

    if (erroSala) {
      alert("Imagem enviada, mas não foi possível carregar a sala: " + erroSala.message);
      setEnviandoMapa(false);
      return;
    }

    const mundoAtual = sala.world_data || {};

    const { error: erroSalvar } = await supabase
      .from("rpg_rooms")
      .update({
        world_data: {
          ...mundoAtual,
          map_image_url: urlData.publicUrl
        }
      })
      .eq("id", roomId);

    if (erroSalvar) {
      alert("Erro ao salvar mapa: " + erroSalvar.message);
    } else {
      setMapaImagem(urlData.publicUrl);
      setCamera({ x: 0, y: 0 });
      setZoom(1);
      alert("Mapa enviado e salvo na sala!");
    }

    setEnviandoMapa(false);
  }

  async function removerMapa() {
    if (!souMestre) return;

    if (!confirm("Deseja remover o mapa personalizado?")) return;

    const { data: sala, error } = await supabase
      .from("rpg_rooms")
      .select("world_data")
      .eq("id", roomId)
      .single();

    if (error) {
      alert("Não foi possível carregar a sala.");
      return;
    }

    const mundoAtual = sala.world_data || {};
    const { map_image_url, ...outrosDados } = mundoAtual;

    const { error: erroSalvar } = await supabase
      .from("rpg_rooms")
      .update({ world_data: outrosDados })
      .eq("id", roomId);

    if (erroSalvar) {
      alert("Erro ao remover mapa: " + erroSalvar.message);
    } else {
      setMapaImagem("");
      alert("Mapa personalizado removido.");
    }
  }

  async function criarOuEditarNPC() {
    if (!souMestre) return;

    if (!nomeNPC.trim()) {
      alert("Digite o nome do NPC.");
      return;
    }

    const vida = Number(vidaNPC);
    const dano = Number(danoNPC);

    if (!Number.isInteger(vida) || vida < 1 || vida > 100000) {
      alert("A vida deve ser um número entre 1 e 100000.");
      return;
    }

    if (!Number.isInteger(dano) || dano < 0 || dano > 100000) {
      alert("A força deve ser um número entre 0 e 100000.");
      return;
    }

    setSalvando(true);

    const dados = {
      name: nomeNPC.trim(),
      image_url: imagemNPC.trim() || null,
      health: vida,
      max_health: vida,
      attack_damage: dano
    };

    const resposta = editandoNPC
      ? await supabase.from("rpg_npcs").update(dados)
          .eq("id", editandoNPC).eq("room_id", roomId)
      : await supabase.from("rpg_npcs").insert({
          ...dados,
          room_id: roomId,
          position_x: 100 + (npcs.length % 5) * 80,
          position_y: 100 + (npcs.length % 3) * 80
        });

    if (resposta.error) {
      alert("Erro ao salvar NPC: " + resposta.error.message);
    } else {
      alert(editandoNPC ? "NPC atualizado!" : "NPC criado!");
      setNomeNPC("");
      setImagemNPC("");
      setVidaNPC("100");
      setDanoNPC("10");
      setEditandoNPC(null);
      await carregarNPCs();
    }

    setSalvando(false);
  }

  function prepararEdicao(npc: NPC) {
    setEditandoNPC(npc.id);
    setNomeNPC(npc.name);
    setImagemNPC(npc.image_url || "");
    setVidaNPC(String(npc.max_health));
    setDanoNPC(String(npc.attack_damage));
  }

  async function excluirNPC(id: string) {
    if (!souMestre) return;
    if (!confirm("Tem certeza que deseja excluir este NPC?")) return;

    const { error } = await supabase.from("rpg_npcs")
      .delete().eq("id", id).eq("room_id", roomId);

    if (error) alert("Erro ao excluir NPC: " + error.message);
    else {
      setNpcSelecionado(null);
      setNpcAtacante(null);
      setNpcMenu(null);
      if (npcFalando === id) {
        setNpcFalando(null);
        if (acao === "npcFalas") setAcao("");
      }
      await carregarNPCs();
    }
  }

  async function salvarConfiguracaoCombate() {
    if (!souMestre) return;

    const dano = Number(danoPadrao);

    if (!Number.isInteger(dano) || dano < 0 || dano > 100000) {
      alert("O dano padrão deve ser um número entre 0 e 100000.");
      return;
    }

    const pontos = Number(pontosSalaTexto);

    if (!Number.isInteger(pontos) || pontos < 0 || pontos > 80) {
      alert("Os pontos de status devem ser um número entre 0 e 80.");
      return;
    }

    const { error } = await supabase.from("rpg_rooms")
      .update({
        default_attack_damage: dano,
        combat_enabled: combateAtivo,
        stat_points: pontos
      }).eq("id", roomId);

    if (error) {
      alert("Erro ao salvar configuração: " + error.message);
    } else {
      setPontosSala(pontos);
      alert("Configurações salvas!");
    }
  }

  async function salvarFalas(npc: NPC) {
    if (!souMestre) return;

    const falas = textoFalas
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);

    const { error } = await supabase.from("rpg_npcs")
      .update({ dialogues: falas })
      .eq("id", npc.id)
      .eq("room_id", roomId);

    if (error) {
      alert("Erro ao salvar falas: " + error.message);
    } else {
      alert("Falas salvas!");
      setNpcEditandoFalas(null);
      setTextoFalas("");
      await carregarNPCs();
    }
  }

  async function npcFalar(npc: NPC, fala: string | null) {
    if (!souMestre) return;

    const { error } = await supabase.from("rpg_npcs")
      .update({ current_dialogue: fala })
      .eq("id", npc.id)
      .eq("room_id", roomId);

    if (error) alert("Erro ao enviar fala: " + error.message);
    else await carregarNPCs();
  }

  async function salvarImagem(url: string) {
    if (!meuJogador) return;

    setSalvando(true);

    const { error } = await supabase.from("rpg_players")
      .update({
        character_data: {
          ...(meuJogador.character_data || {}),
          image_url: url
        }
      }).eq("id", playerId).eq("room_id", roomId);

    if (error) {
      alert("Erro ao salvar imagem: " + error.message);
    } else {
      alert("Imagem atualizada!");
      await carregarJogadores();
      setAcao("");
      setUrlFoto("");
    }

    setSalvando(false);
  }

  async function enviarFoto(arquivo: File) {
    if (!arquivo.type.startsWith("image/")) {
      alert("Escolha um arquivo de imagem.");
      return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {
      alert("A imagem deve ter no máximo 5 MB.");
      return;
    }

    setSalvando(true);

    const nomeArquivo = arquivo.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const caminho = `${roomId}/${playerId}-${Date.now()}-${nomeArquivo}`;

    const { error } = await supabase.storage.from("personagens")
      .upload(caminho, arquivo, {
        contentType: arquivo.type,
        upsert: false
      });

    if (error) {
      alert("Erro ao enviar foto: " + error.message);
      setSalvando(false);
      return;
    }

    const { data } = supabase.storage.from("personagens").getPublicUrl(caminho);
    await salvarImagem(data.publicUrl);
  }

  function andar(chave: string, destinoX: number, destinoY: number) {
    const atual = posicoes[chave] || { x: 250, y: 200 };

    if (animacoes.current[chave]) {
      cancelAnimationFrame(animacoes.current[chave]);
    }

    const inicioX = atual.x;
    const inicioY = atual.y;
    const distancia = Math.hypot(destinoX - inicioX, destinoY - inicioY);
    const duracao = Math.max(250, (distancia / 120) * 1000);
    const inicio = performance.now();

    function animar(tempo: number) {
      const progresso = Math.min((tempo - inicio) / duracao, 1);
      const x = inicioX + (destinoX - inicioX) * progresso;
      const y = inicioY + (destinoY - inicioY) * progresso;

      setPosicoes((anteriores) => ({
        ...anteriores,
        [chave]: { x, y }
      }));

      if (progresso < 1) {
        animacoes.current[chave] = requestAnimationFrame(animar);
      } else {
        delete animacoes.current[chave];
      }
    }

    animacoes.current[chave] = requestAnimationFrame(animar);
  }

  async function moverPersonagem(e: React.MouseEvent<HTMLDivElement>) {
    if (ignorarProximoClique.current) return;
    if (!mapaRef.current) return;

    // clicar no mapa vazio fecha o menu em volta do NPC
    if (npcMenu) {
      setNpcMenu(null);
      return;
    }

    const rect = mapaRef.current.getBoundingClientRect();

    const x = Math.max(0, Math.min(mundo.largura - 50,
      (e.clientX - rect.left - camera.x) / zoom - 20
    ));

    const y = Math.max(0, Math.min(mundo.altura - 50,
      (e.clientY - rect.top - camera.y) / zoom - 20
    ));

    // teleportar jogador (mestre)
    if (teleportandoId && souMestre) {
      const idJogador = teleportandoId;

      const { error } = await supabase.rpc("rpg_teleport_player", {
        p_room_id: roomId,
        p_player_id: idJogador,
        p_x: x,
        p_y: y
      });

      if (error) {
        alert("Erro ao teleportar: " + error.message);
      } else if (canalRolagemRef.current) {
        canalRolagemRef.current.send({
          type: "broadcast",
          event: "teleporte",
          payload: { id: idJogador, x, y }
        });
      } else {
        receberTeleporte({ id: idJogador, x, y });
      }

      setTeleportandoId(null);
      setResultado("");
      await carregarJogadores();
      return;
    }

    // mover baú (mestre)
    if (bauSelecionado && souMestre) {
      const idBau = bauSelecionado;

      const { data, error } = await supabase.from("rpg_chests")
        .update({ position_x: x, position_y: y })
        .eq("id", idBau).eq("room_id", roomId)
        .select();

      if (error) {
        alert("Erro ao mover baú: " + error.message);
      } else if (!data || data.length === 0) {
        alert("O banco não gravou o movimento do baú (política de UPDATE em rpg_chests).");
      }

      setBauSelecionado(null);
      setResultado("");
      await carregarBaus();
      return;
    }

    // mover loja (mestre)
    if (lojaSelecionada && souMestre) {
      const idLoja = lojaSelecionada;

      const { data, error } = await supabase.from("rpg_shops")
        .update({ position_x: x, position_y: y })
        .eq("id", idLoja).eq("room_id", roomId)
        .select();

      if (error) {
        alert("Erro ao mover loja: " + error.message);
      } else if (!data || data.length === 0) {
        alert("O banco não gravou o movimento da loja (política de UPDATE em rpg_shops).");
      }

      setLojaSelecionada(null);
      setResultado("");
      await carregarLojas();
      return;
    }

    if (npcSelecionado && souMestre) {
      const npc = npcs.find((n) => n.id === npcSelecionado);
      if (!npc) return;

      destinos.current["npc-" + npc.id] = { x, y };
      movidoLocal.current["npc-" + npc.id] = Date.now();
      andar("npc-" + npc.id, x, y);

      const { data, error } = await supabase.from("rpg_npcs")
        .update({ position_x: x, position_y: y })
        .eq("id", npc.id).eq("room_id", roomId)
        .select();

      if (error) {
        alert("Erro ao mover NPC: " + error.message);
      } else if (!data || data.length === 0) {
        alert("O banco não gravou o movimento do NPC (política de UPDATE em rpg_npcs).");
      }

      setNpcSelecionado(null);
      setResultado("");
      return;
    }

    if (acao !== "mover" || !meuJogador) return;

    destinos.current[playerId] = { x, y };
    movidoLocal.current[playerId] = Date.now();
    andar(playerId, x, y);

    const { data, error } = await supabase.from("rpg_players")
      .update({ position_x: x, position_y: y })
      .eq("id", playerId).eq("room_id", roomId)
      .select();

    if (error) {
      alert("Erro ao mover: " + error.message);
    } else if (!data || data.length === 0) {
      alert("O banco não gravou o movimento (política de UPDATE em rpg_players).");
    }

    setAcao("");
  }

  function rolarDado(lados: number, nome: string) {
    const numero = Math.floor(Math.random() * lados) + 1;
    setResultado(`🎲 ${nome} tirou ${numero} no D${lados}!`);
  }

  const esperar = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  // TESTE DE AÇÃO: rola um dado e soma o bônus do status escolhido
  async function rolarTeste() {
    if (testeRolando) return;

    if (!meuJogador) {
      alert("Seu personagem não foi encontrado.");
      return;
    }

    const lados = testeDado;
    const roll = Math.floor(Math.random() * lados) + 1;

    const statValor = testeStat === "nenhum" ? 0 : statDoJogador(testeStat);
    const bonus = testeStat === "nenhum" ? 0 : Math.floor(statValor / DIVISOR_STATUS_TESTE);
    const total = roll + bonus;

    let outcome: ResultadoTeste["outcome"];

    if (roll === lados) outcome = "crit";
    else if (roll === 1) outcome = "critfail";
    else if (testeDif > 0) outcome = total >= testeDif ? "success" : "fail";
    else outcome = "open";

    // quando há dificuldade, 1 natural sempre falha e o máximo sempre passa
    const teste: ResultadoTeste = {
      nome: meuJogador.player_name,
      acao: testeAcao.trim(),
      statNome: testeStat === "nenhum" ? "sorte" : nomeStatus(testeStat),
      statValor,
      die: lados,
      roll,
      bonus,
      total,
      dif: testeDif,
      outcome
    };

    setTesteRolando(true);
    setTesteResultado(null);
    await esperar(900);
    setTesteResultado(teste);
    setTesteRolando(false);

    if (canalRolagemRef.current) {
      canalRolagemRef.current.send({
        type: "broadcast",
        event: "teste",
        payload: teste
      });
    } else {
      receberTeste(teste);
    }
  }

  async function atacar(tipoAlvo: "npc" | "player", idAlvo: string) {
    if (atacando) return;

    if (!combateAtivo) {
      alert("O combate está desativado pelo mestre.");
      return;
    }

    const atorTipo = npcAtacante && souMestre ? "npc" : "player";
    const atorId = atorTipo === "npc" ? npcAtacante! : playerId;

    if (atorTipo === "player") {
      if (!meuJogador) {
        alert("Seu personagem não foi encontrado.");
        return;
      }

      if (meuJogador.is_defeated) {
        alert("Seu personagem está derrotado.");
        return;
      }
    }

    if (atorTipo === "npc" && !souMestre) {
      alert("Somente o mestre pode controlar NPCs.");
      return;
    }

    // habilidades marcadas pelo jogador, cada uma com o dado escolhido
    const habilidades =
      atorTipo === "player"
        ? STATUS_INFO
            .filter((s) => escolhas[s.chave].ativa)
            .map((s) => ({ stat: s.chave, die: escolhas[s.chave].dado }))
        : [];

    setAtacando(true);
    setDadoGirando(true);
    setResultadoAtaque(null);
    setRevelados(0);
    setValorDadoMostrado(null);
    setRotuloDado("");
    setResultado("🎲 Rolando os dados...");

    const { data, error } = await supabase.rpc("rpg_combo_attack", {
      p_room_id: roomId,
      p_actor_type: atorTipo,
      p_actor_id: atorId,
      p_target_type: tipoAlvo,
      p_target_id: idAlvo,
      p_abilities: habilidades,
      p_attack_die: dadoAtaque
    });

    if (error) {
      setAtacando(false);
      setDadoGirando(false);
      setResultado("Erro no ataque: " + error.message);
      alert("Erro no ataque: " + error.message);
      return;
    }

    const dado = data as ResultadoAtaque;
    setResultadoAtaque(dado);

    // uma etapa para cada habilidade escolhida e a última para o ataque
    const etapas = [
      ...dado.abilities.map((a) => ({
        rotulo: `${nomeStatus(a.stat)} (D${a.die})`,
        valor: a.roll
      })),
      {
        rotulo: `Ataque (D${dado.attack_die})`,
        valor: dado.attack_roll
      }
    ];

    for (let i = 0; i < etapas.length; i++) {
      setRotuloDado(etapas[i].rotulo);
      setValorDadoMostrado(null);
      setDadoGirando(true);
      await esperar(1000);
      setDadoGirando(false);
      setValorDadoMostrado(etapas[i].valor);
      setRevelados(i + 1);
      await esperar(650);
    }

    let mensagem =
      `⚔️ ${dado.attacker_name} atacou ${dado.target_name}: ` +
      (dado.outcome === "critical"
        ? "CRÍTICO! "
        : dado.outcome === "graze"
          ? "de raspão. "
          : dado.outcome === "miss"
          ? "errou. "
          : "acertou. ") +
      `${vida(dado.damage)} de dano. Vida restante: ${vida(dado.health)}/${vida(dado.max_health)}`;

    if (dado.defeated) mensagem += " — DERROTADO!";

    setResultado(mensagem);

    // mostra o resultado final para todos da sala
    if (canalRolagemRef.current) {
      canalRolagemRef.current.send({
        type: "broadcast",
        event: "ataque",
        payload: dado
      });
    } else {
      receberAtaque(dado);
    }

    setAtacando(false);
    setAlvoSelecionado(null);
    setNpcAtacante(null);

    await carregarJogadores();
    await carregarNPCs();
  }

  function selecionarAlvo(tipo: "npc" | "player", id: string) {
    if (acao !== "atacar") return;
    if (atacando) return;

    setAlvoSelecionado({ tipo, id });
    setResultadoAtaque(null);

    const nome = tipo === "npc"
      ? npcs.find((n) => n.id === id)?.name
      : jogadores.find((j) => j.id === id)?.player_name;

    setResultado(`Alvo selecionado: ${nome || "Alvo"}. Clique em Atacar.`);
  }

  function abrirAcao(nome: string) {
    setAcao(nome);
    setMenuAberto(false);
  }

  // CLIQUE NO NPC: o mestre abre o menu em volta dele, o jogador ouve a fala
  function cliqueNoNPC(npc: NPC) {
    if (ignorarProximoClique.current) return;

    if (acao === "atacar") {
      selecionarAlvo("npc", npc.id);
      return;
    }

    if (souMestre) {
      setNpcSelecionado(null);
      setBauSelecionado(null);
      setNpcMenu(npcMenu === npc.id ? null : npc.id);
      return;
    }

    // jogador: não atrapalha quem está escolhendo onde andar
    if (acao === "mover") return;

    const falas = (npc.dialogues || []).filter(Boolean);

    const fala =
      npc.current_dialogue ||
      (falas.length > 0
        ? falas[Math.floor(Math.random() * falas.length)]
        : "");

    setConversaNpc({
      nome: npc.name,
      fala: fala || "Este personagem não tem nada a dizer."
    });
    setMenuAberto(false);
    setAcao("conversar");
  }

  // CLIQUE NO BAÚ: abre o conteúdo
  function cliqueNoBau(bau: Bau) {
    if (ignorarProximoClique.current) return;
    if (acao === "mover" || acao === "atacar") return;
    if (bauSelecionado) return;

    setNpcMenu(null);
    setNpcSelecionado(null);
    setMenuAberto(false);
    setBauAberto(bau.id);
    setAcao("bau");
  }

  // CLIQUE NA LOJA: só abre se o jogador estiver perto (o mestre abre de qualquer lugar)
  function cliqueNaLoja(loja: Loja) {
    if (ignorarProximoClique.current) return;
    if (acao === "mover" || acao === "atacar") return;
    if (bauSelecionado || lojaSelecionada) return;

    if (!souMestre && !pertoDaLoja(loja)) {
      const aviso = `🏪 ${loja.name}: chegue mais perto para entrar na loja.`;
      setResultado(aviso);
      setTimeout(() => setResultado((r) => (r === aviso ? "" : r)), 3000);
      return;
    }

    setNpcMenu(null);
    setNpcSelecionado(null);
    setMenuAberto(false);
    setLojaAberta(loja.id);
    setAcao("loja");
  }

  const valorDado = dadoGirando
    ? "🎲"
    : resultadoAtaque && valorDadoMostrado !== null
      ? valorDadoMostrado
      : "D" + dadoAtaque;

  const mostrarFolha =
    (npcSelecionado && souMestre) ||
    (bauSelecionado && souMestre) ||
    (lojaSelecionada && souMestre) ||
    (teleportandoId && souMestre) ||
    !!acao ||
    !!resultado;

  const acoesComTextoProprio = ["atacar", "dados", "interagir", "npcFalas", "conversar", "bau", "loja"];

  return (
    <div className="game-root">

      {/* MAPA EM TELA CHEIA */}
      <div
        ref={mapaRef}
        className="game-view"
        onPointerDown={iniciarArrastoCamera}
        onPointerMove={moverCamera}
        onPointerUp={finalizarArrastoCamera}
        onPointerCancel={finalizarArrastoCamera}
        onWheel={zoomMouse}
        onClick={moverPersonagem}
      >
        <div
          className="game-world"
          style={{
            width: mundo.largura,
            height: mundo.altura,
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${zoom})`,
            ...(mapaImagem
              ? {
                  backgroundImage: `url("${mapaImagem}")`,
                  backgroundSize: "100% 100%",
                  backgroundPosition: "center",
                  backgroundRepeat: "no-repeat"
                }
              : {})
          }}
        >

          {/* BAÚS (oculto para os jogadores quando o mestre esconde) */}
          {baus
            .filter((b) => souMestre || !b.is_hidden)
            .map((b) => (
              <div
                key={b.id}
                className={"token is-chest" + (bauSelecionado === b.id ? " targeted" : "")}
                data-personagem="true"
                title={b.name + (b.is_hidden ? " (oculto)" : "")}
                style={{
                  left: Number(b.position_x),
                  top: Number(b.position_y),
                  opacity: b.is_hidden ? 0.5 : 1
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  cliqueNoBau(b);
                }}
              >
                <div className="token-avatar">
                  <span>{b.icon || "🧰"}</span>
                </div>

                <div className="token-label">
                  {b.name}
                  {b.is_hidden ? " (oculto)" : ""}
                </div>
              </div>
            ))}

          {/* LOJAS (fechadas só o mestre vê) — ícone maior que players e NPCs */}
          {lojas
            .filter((l) => souMestre || !l.is_hidden)
            .map((l) => (
              <div
                key={l.id}
                className={"token is-chest is-shop" + (lojaSelecionada === l.id ? " targeted" : "")}
                data-personagem="true"
                title={l.name + (l.is_hidden ? " (fechada)" : "")}
                style={{
                  left: Number(l.position_x),
                  top: Number(l.position_y),
                  opacity: l.is_hidden ? 0.5 : 1
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  cliqueNaLoja(l);
                }}
              >
                <div
                  className="token-avatar"
                  style={{
                    width: TAMANHO_ICONE_LOJA,
                    height: TAMANHO_ICONE_LOJA,
                    fontSize: Math.round(TAMANHO_ICONE_LOJA * 0.57)
                  }}
                >
                  <IconeLoja loja={l} />
                </div>

                <div className="token-label">
                  {l.name}
                  {l.is_hidden ? " (fechada)" : ""}
                </div>
              </div>
            ))}

          {/* NPCs */}
          {npcs.map((npc) => {
            const chave = "npc-" + npc.id;
            const pos = posicoes[chave] || {
              x: Number(npc.position_x),
              y: Number(npc.position_y)
            };

            const classes = [
              "token",
              "is-npc",
              npc.is_defeated ? "down" : "",
              npcAtacante === npc.id ? "attacker" : "",
              npcMenu === npc.id || npcSelecionado === npc.id ? "targeted" : "",
              alvoSelecionado?.id === npc.id ? "targeted" : ""
            ].join(" ");

            return (
              <div
                key={npc.id}
                className={classes}
                data-personagem="true"
                title={`${npc.name} | Vida: ${vida(npc.health)}/${vida(npc.max_health)}`}
                style={{ left: pos.x, top: pos.y }}
                onClick={(e) => {
                  e.stopPropagation();
                  cliqueNoNPC(npc);
                }}
              >
                <div className="token-avatar">
                  {npc.image_url
                    ? <img src={npc.image_url} alt={npc.name} />
                    : <span>👹</span>}
                </div>

                <div className="token-label">
                  {npc.name}
                  <BarraVida atual={npc.health} maximo={npc.max_health} />
                  <div style={{ fontSize: 9 }}>
                    {vida(npc.health)}/{vida(npc.max_health)}
                  </div>
                </div>

                {npc.current_dialogue && (
                  <div className="bubble">{npc.current_dialogue}</div>
                )}
              </div>
            );
          })}

          {/* JOGADORES */}
          {jogadores
            .filter((j) => !modoPreparacao && !j.is_master && !(souMestre && j.id === playerId))
            .map((j) => {
              const pos = posicoes[j.id] || {
                x: Number(j.position_x) || 250,
                y: Number(j.position_y) || 200
              };

              const foto = j.character_data?.image_url;

              const classes = [
                "token",
                j.id === playerId ? "is-me" : "",
                j.is_defeated ? "down" : "",
                alvoSelecionado?.id === j.id ? "targeted" : ""
              ].join(" ");

              return (
                <div
                  key={j.id}
                  className={classes}
                  data-personagem="true"
                  style={{ left: pos.x, top: pos.y }}
                  onClick={(e) => {
                    e.stopPropagation();

                    if (ignorarProximoClique.current) return;

                    if (acao === "atacar") {
                      selecionarAlvo("player", j.id);
                      return;
                    }

                    setResultado(`Você selecionou ${j.player_name}.`);
                    setAcao("interagir");
                  }}
                >
                  <div className="token-avatar">
                    {foto
                      ? <img src={foto} alt={j.player_name} />
                      : <span>👤</span>}
                  </div>

                  <div className="token-label">
                    {j.player_name}
                    {j.is_defeated ? " (derrotado)" : ""}
                    <BarraVida atual={j.health} maximo={j.max_health} />
                    <div style={{ fontSize: 9 }}>
                      {vida(j.health)}/{vida(j.max_health)}
                    </div>
                  </div>
                </div>
              );
            })}

          {/* MENU EM VOLTA DO NPC (só o mestre) */}
          {souMestre && npcDoMenu && (() => {
            const npc = npcDoMenu;
            const pos = posicoes["npc-" + npc.id] || {
              x: Number(npc.position_x),
              y: Number(npc.position_y)
            };
            const centro = centroRadial(pos.x, pos.y, mundo.largura, mundo.altura);

            return (
              <div
                className="radial"
                onClick={(e) => e.stopPropagation()}
                style={{ left: centro.x, top: centro.y }}
              >
                <div className="radial-ring" />

                <button className="radial-btn" style={{ left: "50%", top: 10 }}
                  onClick={() => {
                    setNpcSelecionado(npc.id);
                    setNpcMenu(null);
                    setAcao("");
                    setNpcAtacante(null);
                    setResultado(`NPC ${npc.name} selecionado para mover. Clique no mapa.`);
                  }}>
                  🧭<span>Mover</span>
                </button>

                <button className="radial-btn" style={{ left: 30, top: 155 }}
                  disabled={npc.is_defeated || !combateAtivo}
                  onClick={() => {
                    setNpcAtacante(npc.id);
                    setAcao("atacar");
                    setAlvoSelecionado(null);
                    setResultadoAtaque(null);
                    setNpcMenu(null);
                    setResultado(`${npc.name} será o atacante. Escolha um alvo.`);
                  }}>
                  ⚔️<span>Atacar</span>
                </button>

                <button className="radial-btn" style={{ left: 180, top: 155 }}
                  onClick={() => {
                    setNpcFalando(npc.id);
                    setNpcMenu(null);
                    setAcao("npcFalas");
                    setResultado("");
                  }}>
                  💬<span>Falar</span>
                </button>

                <button className="radial-close" onClick={() => setNpcMenu(null)}>
                  ✕
                </button>
              </div>
            );
          })()}

          {/* MENU RADIAL DO JOGADOR */}
          {menuAberto && meuJogador && !meuJogador.is_master && (
            <div
              className="radial"
              onClick={(e) => e.stopPropagation()}
              style={{ left: centroMenuX, top: centroMenuY }}
            >
              <div className="radial-ring" />

              <button className="radial-btn" style={{ left: "50%", top: 10 }}
                onClick={() => abrirAcao("mover")}>
                🧭<span>Mover</span>
              </button>

              <button className="radial-btn" style={{ left: 180, top: 55 }}
                onClick={() => abrirAcao("inventario")}>
                🎒<span>Itens</span>
              </button>

              <button className="radial-btn" style={{ left: 180, top: 155 }}
                onClick={() => abrirAcao("interagir")}>
                🤝<span>Interagir</span>
              </button>

              <button className="radial-btn" style={{ left: "50%", top: 200 }}
                onClick={() => abrirAcao("dados")}>
                🎲<span>Dados</span>
              </button>

              <button className="radial-btn" style={{ left: 30, top: 155 }}
                onClick={() => abrirAcao("personalizar")}>
                📜<span>Ficha</span>
              </button>

              <button className="radial-btn" style={{ left: 30, top: 55 }}
                onClick={() => {
                  setAcao("atacar");
                  setNpcAtacante(null);
                  setAlvoSelecionado(null);
                  setResultadoAtaque(null);
                  setMenuAberto(false);
                  setResultado("Escolha um NPC ou jogador no mapa para atacar.");
                }}>
                ⚔️<span>Atacar</span>
              </button>

              <button className="radial-close" onClick={() => setMenuAberto(false)}>
                ✕
              </button>
            </div>
          )}
        </div>
      </div>

      {/* CONTROLES NO CANTO SUPERIOR DIREITO */}
      <div className="hud hud-topright">
        <button className="btn btn-sm" onClick={() => alterarZoom(-0.15)}>−</button>
        <span className="zoom-value">{Math.round(zoom * 100)}%</span>
        <button className="btn btn-sm" onClick={() => alterarZoom(0.15)}>+</button>
        <button className="btn btn-sm" onClick={() => {
          setZoom(1);
          setCamera({ x: 0, y: 0 });
        }}>Centralizar</button>

        <button className="btn btn-sm" onClick={() => setLogAberto(!logAberto)}>
          {logAberto ? "Fechar rolagens" : "📜 Rolagens"}
        </button>

        {modoPreparacao && aoVoltarLobby && (
          <button className="btn btn-sm" onClick={aoVoltarLobby}>
            ← Voltar ao lobby
          </button>
        )}

        {modoPreparacao && aoIniciar && (
          <button className="btn btn-sm btn-primary" onClick={aoIniciar}>
            ▶ Iniciar aventura
          </button>
        )}

        {!modoPreparacao && aoVoltarEspera && (
          <button className="btn btn-sm" onClick={aoVoltarEspera}>
            Pausar aventura
          </button>
        )}

        {!modoPreparacao && aoSair && (
          <button className="btn btn-sm btn-danger" onClick={aoSair}>
            Sair da sala
          </button>
        )}
      </div>

      {/* AVISO DO MODO PREPARAÇÃO */}
      {modoPreparacao && (
        <div
          style={{
            position: "fixed",
            top: 10,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 70,
            maxWidth: "88vw",
            padding: "8px 16px",
            borderRadius: 12,
            background: "rgba(20, 14, 34, 0.95)",
            border: "1px solid #8b5cf6",
            color: "#fff",
            fontSize: 13,
            textAlign: "center",
            pointerEvents: "none"
          }}
        >
          🛠️ <strong>Modo preparação</strong> — os jogadores ainda não veem nada.
          Monte o mapa e, quando estiver pronto, clique em Iniciar aventura.
        </div>
      )}

      {/* BOTÃO DO MENU DO JOGADOR */}
      {!souMestre && (
        <div className="dock">
          <button
            className="btn btn-primary"
            onClick={() => setMenuAberto(!menuAberto)}
          >
            {menuAberto ? "Fechar menu" : "☰ Personagem"}
          </button>
          <span className="muted" style={{ marginLeft: 10 }}>
            💰 {meuJogador?.gold ?? 0}
          </span>
        </div>
      )}

      {/* PAINEL DO MESTRE + LISTA DE JOGADORES */}
      <div className="hud-stack">
        {souMestre && (
          <div className={"hud master-panel mp" + (painelMestre ? " mp-open" : "")}>
            <div className="mp-header">
              <strong>👑 Painel do mestre</strong>

              <button
                className="btn btn-sm btn-primary"
                onClick={() => setPainelMestre(!painelMestre)}
              >
                {painelMestre ? "Minimizar" : "Abrir"}
              </button>
            </div>

            {painelMestre && (
              <>
                {/* ABAS */}
                <div className="mp-tabs">
                  {ABAS_MESTRE.map((aba) => {
                    const contagem =
                      aba.id === "npcs"
                        ? npcs.length
                        : aba.id === "baus"
                          ? baus.length
                          : aba.id === "lojas"
                            ? lojas.length
                            : aba.id === "jogadores"
                              ? jogadores.filter((j) => !j.is_master).length
                              : 0;

                    return (
                      <button
                        key={aba.id}
                        className={"mp-tab" + (abaMestre === aba.id ? " active" : "")}
                        onClick={() => setAbaMestre(aba.id)}
                      >
                        <span className="mp-tab-icon">{aba.icone}</span>
                        <span className="mp-tab-nome">{aba.nome}</span>
                        {contagem > 0 && <span className="mp-badge">{contagem}</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="mp-body">

                  {/* ============ ABA MAPA ============ */}
                  {abaMestre === "mapa" && (
                    <>
                      <details className="mp-details" open>
                        <summary>🗺️ Cenário da sala</summary>

                        <p className="muted">
                          Envie uma imagem para usar como cenário desta sala.
                        </p>

                        <label className="upload-label">
                          {enviandoMapa ? "Enviando mapa..." : "📁 Escolher mapa do dispositivo"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={enviandoMapa}
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const arquivo = e.target.files?.[0];
                              if (arquivo) enviarMapa(arquivo);
                              e.target.value = "";
                            }}
                          />
                        </label>

                        {mapaImagem && (
                          <>
                            <p style={{ color: "var(--ok)", fontSize: 13 }}>
                              ✓ Mapa personalizado ativo
                            </p>
                            <button className="btn btn-danger btn-sm" onClick={removerMapa}>
                              Remover mapa
                            </button>
                          </>
                        )}
                      </details>

                      <details className="mp-details" open>
                        <summary>⚔️ Combate e status</summary>

                        <label>
                          <input
                            type="checkbox"
                            checked={combateAtivo}
                            onChange={(e) => setCombateAtivo(e.target.checked)}
                          />
                          {" "}Permitir combate
                        </label>

                        <label className="field" style={{ marginTop: 12 }}>
                          Dano padrão dos jogadores
                          <input
                            type="number"
                            min="0"
                            value={danoPadrao}
                            onChange={(e) => setDanoPadrao(e.target.value)}
                          />
                        </label>

                        <label className="field">
                          Pontos de status para distribuir (0 a 80)
                          <input
                            type="number"
                            min="0"
                            max="80"
                            value={pontosSalaTexto}
                            onChange={(e) => setPontosSalaTexto(e.target.value)}
                          />
                        </label>

                        <button className="btn btn-primary btn-sm" onClick={salvarConfiguracaoCombate}>
                          Salvar configurações
                        </button>
                      </details>
                    </>
                  )}

                  {/* ============ ABA NPCs ============ */}
                  {abaMestre === "npcs" && (
                    <>
                      <details className="mp-details" open={!!editandoNPC || npcs.length === 0}>
                        <summary>➕ {editandoNPC ? "Editar NPC" : "Criar NPC"}</summary>

                        <label className="field">
                          Nome do NPC
                          <input
                            value={nomeNPC}
                            onChange={(e) => setNomeNPC(e.target.value)}
                            placeholder="Ex: Goblin"
                          />
                        </label>

                        <label className="field">
                          URL da imagem
                          <input
                            value={imagemNPC}
                            onChange={(e) => setImagemNPC(e.target.value)}
                            placeholder="https://site.com/imagem.png"
                          />
                        </label>

                        {imagemNPC && (
                          <img
                            src={imagemNPC}
                            alt="Prévia do NPC"
                            style={{ width: 75, height: 75, objectFit: "cover", borderRadius: 12, marginBottom: 12 }}
                          />
                        )}

                        <label className="field">
                          Vida do NPC
                          <input
                            type="number"
                            min="1"
                            value={vidaNPC}
                            onChange={(e) => setVidaNPC(e.target.value)}
                          />
                        </label>

                        <label className="field">
                          Força do NPC (dano do ataque)
                          <input
                            type="number"
                            min="0"
                            value={danoNPC}
                            onChange={(e) => setDanoNPC(e.target.value)}
                          />
                        </label>

                        <button className="btn btn-primary btn-sm" disabled={salvando} onClick={criarOuEditarNPC}>
                          {salvando ? "Salvando..." : editandoNPC ? "Salvar edição" : "Criar NPC"}
                        </button>

                        {editandoNPC && (
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              setEditandoNPC(null);
                              setNomeNPC("");
                              setImagemNPC("");
                              setVidaNPC("100");
                              setDanoNPC("10");
                            }}
                          >
                            Cancelar edição
                          </button>
                        )}
                      </details>

                      <details className="mp-details" open>
                        <summary>📋 Estoque de NPCs ({npcs.length})</summary>

                        <p className="muted">
                          Para mover, atacar ou fazer o NPC falar, clique nele no mapa.
                        </p>

                        {npcs.length === 0 && (
                          <div className="empty">Nenhum NPC criado ainda.</div>
                        )}

                        {npcs.map((npc) => (
                          <div key={npc.id} className="npc-card">
                            <div className="mp-card-top">
                              {npc.image_url
                                ? <img className="mp-mini" src={npc.image_url} alt="" />
                                : <span className="mp-mini mp-mini-emoji">👹</span>}

                              <div>
                                <strong>{npc.name}</strong>
                                <div className="muted" style={{ fontSize: 12 }}>
                                  ❤️ {vida(npc.health)}/{vida(npc.max_health)} · 💪 {npc.attack_damage}
                                  {npc.is_defeated ? " · ☠️ derrotado" : ""}
                                </div>
                              </div>
                            </div>

                            <div className="mp-actions">
                              <button
                                className="btn btn-sm"
                                onClick={() => {
                                  prepararEdicao(npc);
                                }}
                              >
                                ✏️ Editar
                              </button>

                              <button className="btn btn-sm btn-danger" onClick={() => excluirNPC(npc.id)}>
                                🗑️ Excluir
                              </button>
                            </div>

                            <details className="mp-details mp-sub">
                              <summary>💬 Falas ({(npc.dialogues || []).length})</summary>

                              {(npc.dialogues || []).length === 0 && (
                                <p className="muted">Nenhuma fala cadastrada.</p>
                              )}

                              {(npc.dialogues || []).map((fala, index) => (
                                <div key={index} className="fala">{fala}</div>
                              ))}

                              <button
                                className="btn btn-sm"
                                onClick={() => {
                                  setNpcEditandoFalas(npc.id);
                                  setTextoFalas((npc.dialogues || []).join("\n"));
                                }}
                              >
                                Editar falas
                              </button>

                              {npcEditandoFalas === npc.id && (
                                <div style={{ marginTop: 8 }}>
                                  <textarea
                                    className="input"
                                    value={textoFalas}
                                    onChange={(e) => setTextoFalas(e.target.value)}
                                    style={{ minHeight: 100, marginBottom: 8 }}
                                    placeholder={"Olá, viajante!\nO que deseja?"}
                                  />

                                  <button className="btn btn-primary btn-sm" onClick={() => salvarFalas(npc)}>
                                    Salvar falas
                                  </button>

                                  <button className="btn btn-sm" onClick={() => setNpcEditandoFalas(null)}>
                                    Cancelar
                                  </button>
                                </div>
                              )}
                            </details>
                          </div>
                        ))}
                      </details>
                    </>
                  )}

                  {/* ============ ABA JOGADORES ============ */}
                  {abaMestre === "jogadores" && (
                    <>
                      <details className="mp-details" open>
                        <summary>🔍 Espectar e teleportar</summary>

                        <PainelEspectarMestre
                          roomId={roomId}
                          jogadores={jogadores}
                          aoTeleportar={(id) => {
                            setTeleportandoId(id);
                            setBauSelecionado(null);
                            setLojaSelecionada(null);
                            setNpcSelecionado(null);
                            setNpcMenu(null);
                            setAcao("");
                            setPainelMestre(false);
                          }}
                        />
                      </details>

                      <details className="mp-details">
                        <summary>💰 Dinheiro</summary>

                        <PainelDinheiroMestre
                          roomId={roomId}
                          jogadores={jogadores}
                          aoMudar={carregarJogadores}
                        />
                      </details>
                    </>
                  )}

                  {/* ============ ABA ITENS ============ */}
                  {abaMestre === "itens" && (
                    <PainelItensMestre roomId={roomId} jogadores={jogadores} />
                  )}

                  {/* ============ ABA BAÚS ============ */}
                  {abaMestre === "baus" && (
                    <PainelBausMestre
                      roomId={roomId}
                      baus={baus}
                      aoMudar={carregarBaus}
                      aoAbrir={(id) => {
                        setBauAberto(id);
                        setAcao("bau");
                        setNpcMenu(null);
                        setPainelMestre(false);
                      }}
                      aoMover={(id) => {
                        setBauSelecionado(id);
                        setNpcSelecionado(null);
                        setNpcMenu(null);
                        setAcao("");
                        setPainelMestre(false);
                      }}
                    />
                  )}

                  {/* ============ ABA LOJAS ============ */}
                  {abaMestre === "lojas" && (
                    <PainelLojasMestre
                      roomId={roomId}
                      lojas={lojas}
                      jogadores={jogadores}
                      aoMudar={carregarLojas}
                      aoMudarOuro={carregarJogadores}
                      aoAbrir={(id) => {
                        setLojaAberta(id);
                        setAcao("loja");
                        setNpcMenu(null);
                        setPainelMestre(false);
                      }}
                      aoMover={(id) => {
                        setLojaSelecionada(id);
                        setBauSelecionado(null);
                        setNpcSelecionado(null);
                        setNpcMenu(null);
                        setAcao("");
                        setPainelMestre(false);
                      }}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <div className="hud players-list">
          <strong>👥 Jogadores ({jogadores.length})</strong>
          <div className="muted" style={{ fontSize: 11 }}>
            Baús: {baus.filter((b) => souMestre || !b.is_hidden).length} visíveis de {baus.length}
          </div>
          {jogadores.map((j) => (
            <div key={j.id} className="row">
              <span>
                {j.is_master ? "👑 " : "🎮 "}
                {j.player_name}
                {j.is_defeated ? " ☠️" : ""}
              </span>
              <span className="muted">{vida(j.health)}/{vida(j.max_health)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* RESULTADO FINAL DO ATAQUE, VISÍVEL PARA TODOS (some em 5 segundos) */}
      {!logAberto && avisoRolagem && (
        <div
          style={{
            position: "fixed",
            left: "50%",
            bottom: 90,
            transform: "translateX(-50%)",
            zIndex: 60,
            maxWidth: "92vw",
            padding: "10px 18px",
            borderRadius: 14,
            background: "rgba(20, 14, 34, 0.95)",
            border: "1px solid #8b5cf6",
            color: "#fff",
            textAlign: "center",
            pointerEvents: "none"
          }}
        >
          <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>
            {avisoRolagem.total}
          </div>
          <div style={{ fontSize: 13 }}>{avisoRolagem.texto}</div>
        </div>
      )}

      {/* LOG DE ROLAGENS (cada pessoa liga ou desliga só para si) */}
      {logAberto && (
        <div
          className="hud"
          style={{
            position: "fixed",
            right: 12,
            bottom: 12,
            width: 320,
            maxWidth: "92vw",
            maxHeight: "40vh",
            overflowY: "auto",
            zIndex: 60
          }}
        >
          <strong>📜 Rolagens</strong>

          {registros.length === 0 && (
            <p className="muted" style={{ fontSize: 12 }}>
              Nenhum ataque ainda.
            </p>
          )}

          {[...registros].reverse().map((r) => (
            <div key={r.id} style={{ fontSize: 12, marginTop: 6 }}>
              <strong>{r.total}</strong> · {r.texto}
            </div>
          ))}
        </div>
      )}

      {/* AÇÕES E COMBATE */}
      {mostrarFolha && (
        <div className="hud sheet">
          {npcSelecionado && souMestre && (
            <div className="sheet-block">
              <p>👹 NPC selecionado. Clique no destino desejado no mapa.</p>
              <button className="btn btn-sm" onClick={() => setNpcSelecionado(null)}>
                Cancelar movimento
              </button>
            </div>
          )}

          {bauSelecionado && souMestre && (
            <div className="sheet-block">
              <p>🧰 Baú selecionado. Clique no destino desejado no mapa.</p>
              <button className="btn btn-sm" onClick={() => setBauSelecionado(null)}>
                Cancelar movimento
              </button>
            </div>
          )}

          {teleportandoId && souMestre && (
            <div className="sheet-block">
              <p>
                🌀 Teleportar{" "}
                {jogadores.find((j) => j.id === teleportandoId)?.player_name || "jogador"}:
                clique no destino desejado no mapa.
              </p>
              <button className="btn btn-sm" onClick={() => setTeleportandoId(null)}>
                Cancelar teleporte
              </button>
            </div>
          )}

          {lojaSelecionada && souMestre && (
            <div className="sheet-block">
              <p>🏪 Loja selecionada. Clique no destino desejado no mapa.</p>
              <button className="btn btn-sm" onClick={() => setLojaSelecionada(null)}>
                Cancelar movimento
              </button>
            </div>
          )}

          {acao === "atacar" && (
            <div style={{ textAlign: "center" }}>
              <h3>⚔️ Combate</h3>
              <p>{resultado || "Escolha um alvo no mapa."}</p>

              {/* ESCOLHA DE HABILIDADES E DADOS (antes de atacar) */}
              {!atacando && !resultadoAtaque && (
                <div style={{ textAlign: "left", marginBottom: 12 }}>
                  {!atorEhNpc && (
                    <>
                      <p className="muted" style={{ fontSize: 13 }}>
                        Marque as habilidades que quer rolar e escolha o dado de cada uma.
                        Cada uma soma (dado + status) ÷ 5 ao dado de ataque.
                      </p>

                      {STATUS_INFO.map((st) => (
                        <div key={st.chave} className="stat-row">
                          <div>
                            <strong>{st.icone} {st.nome}</strong>
                            <div className="muted" style={{ fontSize: 12 }}>
                              status {statDoJogador(st.chave)}
                            </div>
                          </div>

                          <div className="stat-ctrl">
                            <select
                              className="input"
                              style={{ width: "auto" }}
                              value={escolhas[st.chave].dado}
                              disabled={!escolhas[st.chave].ativa}
                              onChange={(e) =>
                                trocarDadoHabilidade(st.chave, Number(e.target.value))
                              }
                            >
                              {DADOS_PERMITIDOS.map((d) => (
                                <option key={d} value={d}>D{d}</option>
                              ))}
                            </select>

                            <button
                              className={
                                escolhas[st.chave].ativa
                                  ? "btn btn-sm btn-primary"
                                  : "btn btn-sm"
                              }
                              onClick={() => alternarHabilidade(st.chave)}
                            >
                              {escolhas[st.chave].ativa ? "✓ Rolar" : "Rolar"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </>
                  )}

                  <div className="stat-row">
                    <div>
                      <strong>⚔️ Dado do ataque</strong>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Número máximo é crítico; tirar 1 causa só um raspão (0,3)
                      </div>
                    </div>

                    <div className="stat-ctrl">
                      <select
                        className="input"
                        style={{ width: "auto" }}
                        value={dadoAtaque}
                        onChange={(e) => setDadoAtaque(Number(e.target.value))}
                      >
                        {DADOS_PERMITIDOS.map((d) => (
                          <option key={d} value={d}>D{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className={dadoGirando ? "die rolling" : "die"}>
                {valorDado}
              </div>

              {(atacando || resultadoAtaque) && rotuloDado && (
                <p className="muted">{rotuloDado}</p>
              )}

              {resultadoAtaque && (
                <div>
                  {resultadoAtaque.abilities.map((a, i) =>
                    revelados >= i + 1 ? (
                      <div key={a.stat} className="combo-step">
                        <strong>{iconeStatus(a.stat)} {nomeStatus(a.stat)}</strong>
                        <span>
                          D{a.die} {a.roll} + status {a.stat_value}
                          {" → "}+{a.bonus} no ataque
                        </span>
                      </div>
                    ) : null
                  )}

                  {revelados >= resultadoAtaque.abilities.length + 1 && (
                    <>
                      <div className="combo-step">
                        <strong>⚔️ Ataque</strong>
                        <span>
                          D{resultadoAtaque.attack_die} {resultadoAtaque.attack_roll}
                          {resultadoAtaque.total_bonus > 0
                            ? ` + ${resultadoAtaque.total_bonus}`
                            : ""}
                          {" = "}{resultadoAtaque.total}{" → "}
                          {resultadoAtaque.outcome === "critical"
                            ? "crítico!"
                            : resultadoAtaque.outcome === "graze"
                              ? "raspão"
                              : resultadoAtaque.outcome === "miss"
                              ? "errou"
                              : "acertou"}
                          {resultadoAtaque.damage > 0
                            ? ` (${vida(resultadoAtaque.damage)} de dano)`
                            : ""}
                        </span>
                      </div>

                      <p style={{ marginTop: 10 }}>
                        Vida de {resultadoAtaque.target_name}:{" "}
                        {vida(resultadoAtaque.health)}/{vida(resultadoAtaque.max_health)}
                      </p>
                      {resultadoAtaque.defeated && <h3>☠️ Derrotado!</h3>}
                    </>
                  )}
                </div>
              )}

              {alvoSelecionado && !atacando && (
                <button className="btn btn-danger"
                  onClick={() => atacar(alvoSelecionado.tipo, alvoSelecionado.id)}>
                  🎲 Atacar
                </button>
              )}

              {atacando && (
                <button className="btn btn-danger" disabled>
                  🎲 Rolando...
                </button>
              )}

              <button className="btn" disabled={atacando} onClick={() => {
                setAcao("");
                setAlvoSelecionado(null);
                setNpcAtacante(null);
                setResultadoAtaque(null);
              }}>Cancelar</button>
            </div>
          )}

          {acao === "mover" && (
            <p>🧭 Clique no mapa para caminhar até o local.</p>
          )}

          {acao === "personalizar" && (
            <div>
              <h3>📜 Ficha do personagem</h3>
              <p className="muted">
                O mestre liberou {pontosSala} pontos para distribuir (cada status começa em {STATUS_MIN} e vai até {STATUS_MAX}).
                {pontosUsados <= pontosSala
                  ? <> Pontos livres: <strong>{pontosSala - pontosUsados}</strong></>
                  : <> Você está {pontosUsados - pontosSala} ponto(s) acima do limite. Reduza para salvar.</>}
              </p>

              {STATUS_INFO.map((st) => (
                <div key={st.chave} className="stat-row">
                  <div>
                    <strong>{st.icone} {st.nome}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>{st.dica}</div>
                  </div>

                  <div className="stat-ctrl">
                    <button className="btn btn-sm"
                      disabled={stats[st.chave] <= STATUS_MIN}
                      onClick={() => alterarStatus(st.chave, -1)}>−</button>
                    <span className="stat-val">{stats[st.chave]}</span>
                    <button className="btn btn-sm"
                      disabled={stats[st.chave] >= STATUS_MAX || pontosUsados >= pontosSala}
                      onClick={() => alterarStatus(st.chave, 1)}>+</button>
                  </div>
                </div>
              ))}

              <button className="btn btn-primary btn-sm"
                disabled={salvando || pontosUsados > pontosSala}
                onClick={salvarStatus}>
                Salvar status
              </button>

              <h4 style={{ marginTop: 18 }}>🖼️ Imagem do personagem</h4>
              <input
                className="input"
                value={urlFoto}
                onChange={(e) => setUrlFoto(e.target.value)}
                placeholder="https://site.com/imagem.png"
                style={{ marginBottom: 8 }}
              />

              <button className="btn btn-primary btn-sm" disabled={salvando || !urlFoto.trim()}
                onClick={() => {
                  try {
                    const url = new URL(urlFoto.trim());
                    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
                    salvarImagem(url.toString());
                  } catch {
                    alert("Digite uma URL válida.");
                  }
                }}>Salvar URL</button>

              <p style={{ marginTop: 12 }}>Ou escolha uma foto:</p>
              <input type="file" accept="image/*" disabled={salvando}
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  if (arquivo) enviarFoto(arquivo);
                  e.target.value = "";
                }} />

              <div style={{ marginTop: 10 }}>
                <button className="btn btn-sm" onClick={() => setAcao("")}>Fechar</button>
              </div>
            </div>
          )}

          {acao === "inventario" && (
            <InventarioJogador
              roomId={roomId}
              playerId={playerId}
              aoUsou={carregarJogadores}
              aoFechar={() => setAcao("")}
            />
          )}

          {acao === "bau" && bauAtual && (
            <>
            <DinheiroDoBau
              bau={bauAtual}
              roomId={roomId}
              playerId={playerId}
              souMestre={souMestre}
              aoMudar={carregarBaus}
              aoPegou={carregarJogadores}
            />
            <ConteudoBau
              bau={bauAtual}
              souMestre={souMestre}
              playerId={playerId}
              aoMudar={carregarBaus}
              aoPegou={carregarJogadores}
              aoFechar={() => {
                setAcao("");
                setBauAberto(null);
              }}
            />
            </>
          )}

          {acao === "loja" && lojaAtual && (
            <ConteudoLoja
              loja={lojaAtual}
              souMestre={souMestre}
              playerId={playerId}
              ouro={Number(meuJogador?.gold) || 0}
              aoMudar={carregarLojas}
              aoComprou={carregarJogadores}
              aoFechar={() => {
                setAcao("");
                setLojaAberta(null);
              }}
            />
          )}

          {acao === "conversar" && conversaNpc && (
            <div>
              <h3>💬 {conversaNpc.nome}</h3>
              <p>{conversaNpc.fala}</p>
              <button className="btn btn-sm" onClick={() => {
                setAcao("");
                setConversaNpc(null);
              }}>Fechar</button>
            </div>
          )}

          {acao === "npcFalas" && souMestre && npcDasFalas && (
            <div>
              <h3>💬 Falas de {npcDasFalas.name}</h3>

              {(npcDasFalas.dialogues || []).length === 0 && (
                <p className="muted">
                  Este NPC não tem falas. Cadastre no estoque de NPCs, em "Editar falas".
                </p>
              )}

              {(npcDasFalas.dialogues || []).map((fala, index) => (
                <div key={index} className="fala">
                  {fala}
                  <div>
                    <button className="btn btn-sm" onClick={() => npcFalar(npcDasFalas, fala)}>
                      Fazer o NPC falar
                    </button>
                  </div>
                </div>
              ))}

              {npcDasFalas.current_dialogue && (
                <button className="btn btn-sm" onClick={() => npcFalar(npcDasFalas, null)}>
                  Calar NPC
                </button>
              )}

              <div style={{ marginTop: 10 }}>
                <button className="btn btn-sm" onClick={() => {
                  setAcao("");
                  setNpcFalando(null);
                }}>Fechar</button>
              </div>
            </div>
          )}

          {acao === "dados" && (
            <div>
              <h3>🎲 Teste de ação</h3>
              <p className="muted" style={{ fontSize: 13 }}>
                Para ações como pular uma janela ou arrombar uma porta. Rola um dado e soma
                um bônus do status que você escolher (status ÷ {DIVISOR_STATUS_TESTE}).
              </p>

              <label className="field">
                O que você quer fazer?
                <input
                  value={testeAcao}
                  onChange={(e) => setTesteAcao(e.target.value)}
                  placeholder="Ex: Pular a janela"
                />
              </label>

              <label className="field">
                Status usado
                <select
                  value={testeStat}
                  onChange={(e) => setTesteStat(e.target.value as ChaveStatus | "nenhum")}
                >
                  {STATUS_INFO.map((st) => (
                    <option key={st.chave} value={st.chave}>
                      {st.icone} {st.nome} (status {statDoJogador(st.chave)})
                    </option>
                  ))}
                  <option value="nenhum">🍀 Nenhum (só sorte)</option>
                </select>
              </label>

              <p className="muted" style={{ fontSize: 12, marginTop: -4 }}>
                {DICA_STATUS_TESTE[testeStat]}
              </p>

              <label className="field">
                Dado
                <select
                  value={testeDado}
                  onChange={(e) => setTesteDado(Number(e.target.value))}
                >
                  {DADOS_PERMITIDOS.map((d) => (
                    <option key={d} value={d}>D{d}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                Dificuldade
                <select
                  value={testeDif}
                  onChange={(e) => setTesteDif(Number(e.target.value))}
                >
                  {DIFICULDADES_TESTE.map((d) => (
                    <option key={d.valor} value={d.valor}>{d.nome}</option>
                  ))}
                </select>
              </label>

              <div style={{ textAlign: "center" }}>
                <div className={testeRolando ? "die rolling" : "die"}>
                  {testeRolando
                    ? "🎲"
                    : testeResultado
                      ? testeResultado.roll
                      : "D" + testeDado}
                </div>

                <button
                  className="btn btn-primary"
                  disabled={testeRolando}
                  onClick={rolarTeste}
                >
                  {testeRolando ? "Rolando..." : "🎲 Rolar teste"}
                </button>
              </div>

              {testeResultado && !testeRolando && (
                <p style={{ marginTop: 10 }}>{textoTeste(testeResultado)}</p>
              )}

              <hr style={{ margin: "16px 0", opacity: 0.25 }} />

              <h4>🎲 Dado simples</h4>
              {[4, 6, 8, 10, 12, 20, 100].map((n) => (
                <button key={n} className="btn btn-sm"
                  onClick={() => rolarDado(n, meuJogador?.player_name || "Jogador")}>
                  D{n}
                </button>
              ))}
              <p style={{ marginTop: 10 }}>{resultado}</p>
              <button className="btn btn-sm" onClick={() => setAcao("")}>Fechar</button>
            </div>
          )}

          {acao === "interagir" && (
            <div>
              <h3>🤝 Interação</h3>
              <p>{resultado || "Selecione outro personagem."}</p>
              <button className="btn btn-sm" onClick={() => setAcao("")}>Fechar</button>
            </div>
          )}

          {resultado && !acoesComTextoProprio.includes(acao) && (
            <p>{resultado}</p>
          )}
        </div>
      )}
    </div>
  );
}
