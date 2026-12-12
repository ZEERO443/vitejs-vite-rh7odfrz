import { useState } from "react";
import { supabase } from "./supabase";

// envia uma imagem para o bucket "personagens" e devolve o link público
export async function enviarImagem(
  roomId: string,
  pasta: string,
  arquivo: File
): Promise<string | null> {
  const tipos = ["image/png", "image/jpeg", "image/webp", "image/gif"];

  if (!tipos.includes(arquivo.type)) {
    alert("Use uma imagem PNG, JPG, WEBP ou GIF.");
    return null;
  }

  if (arquivo.size > 5 * 1024 * 1024) {
    alert("A imagem deve ter no máximo 5 MB.");
    return null;
  }

  const nomeArquivo = arquivo.name.replace(/[^a-zA-Z0-9.-]/g, "_");
  const caminho = `${roomId}/${pasta}/${Date.now()}-${nomeArquivo}`;

  const { error } = await supabase.storage
    .from("personagens")
    .upload(caminho, arquivo, {
      contentType: arquivo.type,
      upsert: false
    });

  if (error) {
    alert("Erro ao enviar imagem: " + error.message);
    return null;
  }

  const { data } = supabase.storage.from("personagens").getPublicUrl(caminho);
  return data.publicUrl;
}

// campo pronto: colar um link OU enviar do aparelho, com prévia
export function CampoImagem({
  roomId,
  pasta,
  valor,
  aoMudar
}: {
  roomId: string;
  pasta: string;
  valor: string;
  aoMudar: (url: string) => void;
}) {
  const [enviando, setEnviando] = useState(false);

  return (
    <>
      <label className="field">
        Imagem (cole um link ou envie do aparelho)
        <input
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          placeholder="https://site.com/imagem.png"
        />
      </label>

      <label className="upload-label">
        {enviando ? "Enviando imagem..." : "📁 Enviar imagem do dispositivo"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={enviando}
          style={{ display: "none" }}
          onChange={async (e) => {
            const arquivo = e.target.files?.[0];
            e.target.value = "";
            if (!arquivo) return;

            setEnviando(true);
            const url = await enviarImagem(roomId, pasta, arquivo);
            if (url) aoMudar(url);
            setEnviando(false);
          }}
        />
      </label>

      {valor && (
        <img
          src={valor}
          alt="Prévia"
          style={{
            width: 60,
            height: 60,
            objectFit: "cover",
            borderRadius: 10,
            marginBottom: 12
          }}
        />
      )}
    </>
  );
}
