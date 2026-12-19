// Função "pluggy" (app logado, Verify JWT ligado): Nubank pelo Open Finance. Ver pluggy.ts.
import { CORS, responder } from "../_shared/http.ts";
import { tratar } from "./pluggy.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ erro: "Use POST." }, 405);
  const corpo = await req.json().catch(() => ({}));
  return tratar(req, corpo);
});
