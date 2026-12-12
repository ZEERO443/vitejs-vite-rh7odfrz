
import { useState } from "react";
import { supabase } from "./supabase";

type Props = {
  aoEntrar: () => void;
};

export default function Login({ aoEntrar }: Props) {
  const [modo, setModo] = useState<"login" | "cadastro" | "recuperar">("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMensagem("");
    setCarregando(true);

    try {
      if (modo === "cadastro") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: senha,
          options: {
            data: {
              display_name: nome.trim()
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          aoEntrar();
        } else {
          setMensagem(
            "Conta criada! Confirme seu e-mail e depois faça login."
          );
        }
      }

      if (modo === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: senha
        });

        if (error) throw error;

        aoEntrar();
      }

      if (modo === "recuperar") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim()
        );

        if (error) throw error;

        setMensagem("Enviamos um link de recuperação para seu e-mail.");
      }
    } catch (error: any) {
      setMensagem(error.message || "Ocorreu um erro.");
    } finally {
      setCarregando(false);
    }
  }

  const botao = {
    width: "100%",
    padding: 12,
    border: "none",
    borderRadius: 8,
    background: "#8955e8",
    color: "white",
    fontWeight: "bold" as const,
    cursor: "pointer",
    marginTop: 12
  };

  const campo = {
    width: "100%",
    boxSizing: "border-box" as const,
    padding: 12,
    borderRadius: 8,
    border: "1px solid #51456c",
    background: "#211d30",
    color: "white",
    marginTop: 8
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #100d1c, #29203f)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
      color: "white"
    }}>
      <form
        onSubmit={enviar}
        style={{
          width: "100%",
          maxWidth: 400,
          background: "#171525",
          padding: 28,
          borderRadius: 16,
          border: "1px solid #51456c",
          boxSizing: "border-box"
        }}
      >
        <h1 style={{ textAlign: "center", color: "#b78aff" }}>
          RPG WORLD STUDIO
        </h1>

        <p style={{ textAlign: "center", color: "#aaa" }}>
          {modo === "login" && "Entre no seu mundo."}
          {modo === "cadastro" && "Crie sua conta de aventureiro."}
          {modo === "recuperar" && "Recupere o acesso à sua conta."}
        </p>

        {modo === "cadastro" && (
          <>
            <label>Nome do jogador</label>
            <input
              style={campo}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Como deseja ser chamado?"
              required
            />
          </>
        )}

        <label>E-mail</label>
        <input
          style={campo}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="seu@email.com"
          required
        />

        {modo !== "recuperar" && (
          <>
            <label>Senha</label>
            <input
              style={campo}
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Mínimo de 8 caracteres"
              minLength={8}
              required
            />
          </>
        )}

        {mensagem && (
          <p style={{
            background: "#30234a",
            padding: 10,
            borderRadius: 8,
            overflowWrap: "anywhere"
          }}>
            {mensagem}
          </p>
        )}

        <button type="submit" style={botao} disabled={carregando}>
          {carregando
            ? "Aguarde..."
            : modo === "login"
            ? "Entrar"
            : modo === "cadastro"
            ? "Criar conta"
            : "Enviar recuperação"}
        </button>

        <div style={{ textAlign: "center", marginTop: 18 }}>
          {modo === "login" && (
            <>
              <p>
                Não tem conta?{" "}
                <button type="button" onClick={() => {
                  setModo("cadastro");
                  setMensagem("");
                }}>Cadastre-se</button>
              </p>
              <button type="button" onClick={() => {
                setModo("recuperar");
                setMensagem("");
              }}>Esqueci minha senha</button>
            </>
          )}

          {modo !== "login" && (
            <button type="button" onClick={() => {
              setModo("login");
              setMensagem("");
            }}>Voltar ao login</button>
          )}
        </div>
      </form>
    </div>
  );
}
