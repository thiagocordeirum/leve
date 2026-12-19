// Nubank pelo Open Finance, com o acesso pessoal do Meu Pluggy (passo a passo em OPENFINANCE.md).
// Só lê: busca contas e transações na Pluggy e devolve tudo já classificado; o app mostra a lista para conferir
// e grava o que a pessoa marcar, como na importação do CSV. Nada é gravado aqui.
// Segredos: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITENS (ids das conexões, separados por vírgula) e
// PLUGGY_EMAIL (e-mail da conta do Leve que pode usar; o acesso pessoal é de uma pessoa só).
import { responder } from "../_shared/http.ts";

const API = "https://api.pluggy.ai";
const env = (k) => Deno.env.get(k) ?? "";
const lista = (s) => String(s || "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

// Data da transação em São Paulo. Data sem hora (meia-noite UTC) fica como veio, para não cair no dia anterior.
export function dataSP(d) {
  const s = String(d ?? "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /T00:00:00(\.000)?Z$/.test(s)) return s.slice(0, 10);
  const t = new Date(s);
  return isNaN(+t) ? "" : t.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

const CAIXINHA = /\brdb\b|caixinha|dinheiro guardado|dinheiro resgatado|\bcdb\b/i;
const metodoDe = (t) => {
  const s = `${t.paymentData?.paymentMethod ?? ""} ${t.paymentData?.referenceNumber ?? ""} ${t.description ?? ""}`;
  return /\bpix\b/i.test(s) ? "pix" : /boleto/i.test(s) ? "boleto" : /\bted\b|\bdoc\b|transfer[eê]ncia/i.test(s) ? "transf" : "";
};

/* Conta corrente: v com sinal (saída negativa), como no extrato em CSV. tipo diz o que não é saída comum:
   resgate/deposito (caixinha), fatura (pagamento da fatura), proprio (para outra conta da mesma pessoa). */
export function linhaConta(t) {
  const saida = t.type === "DEBIT", valor = Math.abs(+t.amount || 0);
  const outro = saida ? t.paymentData?.receiver : t.paymentData?.payer;
  const nome = String(outro?.name || t.merchant?.name || t.merchant?.businessName || "").trim();
  const cat = String(t.category || ""), desc = String(t.description || t.descriptionRaw || "").trim();
  let tipo = null;
  if (CAIXINHA.test(desc) || /^investments?\b|fixed income|automatic investment/i.test(cat)) tipo = saida ? "deposito" : "resgate";
  else if (/credit card payment/i.test(cat) || /pagamento (de|da) fatura/i.test(desc)) tipo = "fatura";
  else if (/same person transfer/i.test(cat)) tipo = "proprio";
  return {
    id: "of-" + t.id, d: dataSP(t.date), v: saida ? -valor : valor, desc, nome, metodo: metodoDe(t),
    pessoa: outro?.documentNumber?.type === "CPF", tipo, pendente: t.status === "PENDING", ordem: +t.order || 0,
  };
}

/* Crédito: só compras (DEBIT). ignorar diz por que fica de fora, como na fatura em CSV: pagamento e estorno
   (entradas), tarifa, juros e parcelas (as parcelas já estão nos fixos). */
export function linhaCartao(t) {
  const m = t.creditCardMetadata || {}, desc = String(t.description || t.descriptionRaw || "").trim();
  const ignorar = t.type !== "DEBIT" ? "entrada"
    : m.feeType || m.otherCreditsType ? "tarifa"
    : (+m.totalInstallments > 1 || m.paymentType === "INSTALLMENT") ? "parcela"
    : /pagamento|iof|juros|rotativo|valor pendente|parcela|estorno|cr[eé]dito de/i.test(desc) ? "tarifa"
    : null;
  return {
    id: "of-" + t.id, d: dataSP(t.date), v: Math.abs(+t.amount || 0), desc,
    nome: String(t.merchant?.name || t.merchant?.businessName || "").trim(), ignorar, pendente: t.status === "PENDING",
  };
}

async function chaveAPI() {
  const r = await fetch(`${API}/auth`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: env("PLUGGY_CLIENT_ID"), clientSecret: env("PLUGGY_CLIENT_SECRET") }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.apiKey) throw new Error(`auth ${r.status} ${j.message ?? ""}`);
  return j.apiKey;
}

async function pegar(chave, caminho, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));
  const r = await fetch(`${API}/${caminho}${q.size ? "?" + q : ""}`, { headers: { "X-API-KEY": chave, Accept: "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`${caminho} ${r.status} ${j.message ?? ""}`); e.status = r.status; throw e; }
  return j;
}

// Todas as transações da conta desde a data (lista com cursor; se não houver, a lista por páginas).
async function transacoes(chave, conta, desde) {
  const todas = [];
  try {
    let after;
    for (let i = 0; i < 40; i++) {
      const p = await pegar(chave, "v2/transactions", { accountId: conta, dateFrom: desde, after });
      todas.push(...(p.results ?? []));
      after = p.next ? new URL(p.next, API).searchParams.get("after") : null;
      if (!after) return todas;
    }
    return todas;
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  for (let page = 1; page <= 40; page++) {
    const p = await pegar(chave, "transactions", { accountId: conta, from: desde, pageSize: 500, page });
    todas.push(...(p.results ?? []));
    if (page >= (p.totalPages ?? 1)) break;
  }
  return todas;
}

function falha(e) {
  const d = String(e?.message ?? e);
  console.error("pluggy:", d);
  const erro = /^auth 4/.test(d) ? "A Pluggy recusou o Client ID ou o Client Secret. Confira os segredos no Supabase."
    : / 40[34] /.test(d) ? "A Pluggy não achou a conexão. Confira PLUGGY_ITENS e se a conexão está liberada para a API no Meu Pluggy."
    : "Não deu para falar com a Pluggy agora. Tente de novo em alguns minutos.";
  return responder({ erro }, 502);
}

// { acao:'status' } → { pronto }   |   { acao:'puxar', dias? } → { contas, conta, cartao }
export async function tratar(req, corpo) {
  const auth = req.headers.get("Authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? env("SUPABASE_ANON_KEY");
  const quem = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: auth, apikey } }).catch(() => null);
  if (!quem?.ok) return responder({ erro: "Entre no Leve para usar o Open Finance." }, 401);
  const user = await quem.json().catch(() => ({}));
  const email = String(user.email ?? "").toLowerCase();
  const itens = lista(env("PLUGGY_ITENS"));
  const pronto = !!(env("PLUGGY_CLIENT_ID") && env("PLUGGY_CLIENT_SECRET") && itens.length && email && lista(env("PLUGGY_EMAIL").toLowerCase()).includes(email));
  if (corpo.acao === "status") return responder({ pronto });
  if (corpo.acao !== "puxar") return responder({ erro: "Ação desconhecida." }, 400);
  if (!pronto) return responder({ erro: "O Open Finance não está ligado para esta conta." }, 403);

  const dias = Math.min(Math.max(Math.round(+corpo.dias || 35), 1), 365);
  const desde = new Date(Date.now() - dias * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  try {
    const chave = await chaveAPI();
    const contas = [], conta = [], cartao = [];
    for (const item of itens) {
      const info = await pegar(chave, `items/${encodeURIComponent(item)}`).catch(() => null);  // só para mostrar quando o banco atualizou
      const ac = await pegar(chave, "accounts", { itemId: item });
      for (const a of ac.results ?? []) {
        const credito = a.type === "CREDIT";
        contas.push({ nome: a.marketingName || a.name || (credito ? "Crédito" : "Conta"), tipo: credito ? "cartao" : "conta",
          atualizado: info?.lastUpdatedAt ?? null, status: info?.status ?? null });
        const txs = await transacoes(chave, a.id, desde);
        if (credito) cartao.push(...txs.map(linhaCartao));
        else conta.push(...txs.map(linhaConta));
      }
    }
    // ordem do dia (para parear resgate e saída), do mais antigo para o mais novo
    conta.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.ordem - b.ordem);
    cartao.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
    console.log(`pluggy ${contas.length} conta(s) ${conta.length}+${cartao.length} transações desde ${desde}`);
    return responder({ desde, contas, conta: conta.filter((l) => l.d), cartao: cartao.filter((l) => l.d) });
  } catch (e) {
    return falha(e);
  }
}
