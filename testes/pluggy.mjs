// Testa a função pluggy no Node, com login e API da Pluggy de mentira.
// Uso: npx esbuild supabase/functions/pluggy/index.ts --bundle --platform=neutral --format=esm --outfile=/tmp/fn-pluggy.mjs
//      node testes/pluggy.mjs /tmp/fn-pluggy.mjs
const envs = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", PLUGGY_CLIENT_ID: "cid", PLUGGY_CLIENT_SECRET: "sec",
  PLUGGY_ITENS: "item-1", PLUGGY_EMAIL: "Dono@Exemplo.com" };
globalThis.Deno = { env: { get: (k) => envs[k] }, serve: (h) => { globalThis.H = h; } };

const tx = (o) => ({ status: "POSTED", creditCardMetadata: null, category: null, ...o });
const CONTA = [
  tx({ id: "a1", date: "2026-12-10T00:00:00.000Z", type: "DEBIT", amount: -32.9, description: "Compra no débito", merchant: { name: "PADARIA BOM PAO", businessName: "x", cnpj: "1" }, order: 1 }),
  tx({ id: "a2", date: "2026-12-11T15:20:00.000Z", type: "DEBIT", amount: -50, description: "Transferência enviada pelo Pix", paymentData: { paymentMethod: "PIX", receiver: { name: "MARIA DA SILVA", documentNumber: { type: "CPF", value: "***" } } } }),
  tx({ id: "a3", date: "2026-12-12T00:00:00.000Z", type: "CREDIT", amount: 200, description: "Resgate RDB", order: 1 }),
  tx({ id: "a4", date: "2026-12-12T00:00:00.000Z", type: "DEBIT", amount: -120, description: "Compra no débito", merchant: { name: "LOJA X", businessName: "x", cnpj: "1" }, order: 2 }),
  tx({ id: "a5", date: "2026-12-13T00:00:00.000Z", type: "DEBIT", amount: -900, description: "Pagamento de fatura", category: "Credit card payment" }),
  tx({ id: "a6", date: "2026-12-14T00:00:00.000Z", type: "DEBIT", amount: -300, description: "Aplicação RDB" }),
  tx({ id: "a7", date: "2026-12-15T00:00:00.000Z", type: "DEBIT", amount: -400, description: "Transferência enviada", category: "Same person transfer - PIX", paymentData: { paymentMethod: "PIX", receiver: { name: "EU MESMO" } } }),
  tx({ id: "a8", date: "2026-12-16T00:00:00.000Z", type: "CREDIT", amount: 3200, description: "Salário", category: "Salary" }),
];
const CARTAO = [
  tx({ id: "c1", date: "2026-12-10T00:00:00.000Z", type: "DEBIT", amount: 45.5, description: "IFOOD *RESTAURANTE", merchant: { name: "IFOOD", businessName: "x", cnpj: "1" } }),
  tx({ id: "c2", date: "2026-12-11T00:00:00.000Z", type: "DEBIT", amount: 100, description: "LOJA GRANDE", creditCardMetadata: { installmentNumber: 2, totalInstallments: 5 } }),
  tx({ id: "c3", date: "2026-12-12T00:00:00.000Z", type: "CREDIT", amount: 900, description: "Pagamento recebido" }),
  tx({ id: "c4", date: "2026-12-12T00:00:00.000Z", type: "DEBIT", amount: 3.2, description: "IOF de compra internacional" }),
  tx({ id: "c5", date: "2026-12-13T00:00:00.000Z", type: "DEBIT", amount: 39.9, description: "NETFLIX.COM", status: "PENDING" }),
];
let chamadas = [], authOk = true, usarV1 = false;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); chamadas.push(url);
  if (url.endsWith("/auth/v1/user")) return init.headers?.Authorization === "Bearer jwt-valido" ? Response.json({ id: "u1", email: "dono@exemplo.com" })
    : init.headers?.Authorization === "Bearer jwt-outro" ? Response.json({ id: "u2", email: "outra@exemplo.com" }) : new Response("{}", { status: 401 });
  const u = new URL(url);
  if (u.host !== "api.pluggy.ai") throw new Error("host inesperado " + url);
  if (u.pathname === "/auth") { const b = JSON.parse(init.body); return authOk && b.clientId === "cid" && b.clientSecret === "sec" ? Response.json({ apiKey: "chave" }) : Response.json({ message: "invalid" }, { status: 401 }); }
  if (init.headers?.["X-API-KEY"] !== "chave") return Response.json({ message: "no key" }, { status: 403 });
  if (u.pathname === "/items/item-1") return Response.json({ id: "item-1", status: "UPDATED", lastUpdatedAt: "2026-12-18T12:00:00.000Z" });
  if (u.pathname === "/accounts") return u.searchParams.get("itemId") === "item-1"
    ? Response.json({ results: [{ id: "acc-conta", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Conta" }, { id: "acc-cred", type: "CREDIT", subtype: "CREDIT_CARD", name: "Nubank Mastercard" }] })
    : Response.json({ message: "not found" }, { status: 404 });
  const dados = (id) => id === "acc-conta" ? CONTA : CARTAO;
  if (u.pathname === "/v2/transactions") {
    if (usarV1) return Response.json({ message: "not found" }, { status: 404 });
    const todos = dados(u.searchParams.get("accountId")), after = +(u.searchParams.get("after") || 0), fim = after + 3;   // páginas de 3, para testar o cursor
    return Response.json({ results: todos.slice(after, fim), next: fim < todos.length ? `/v2/transactions?after=${fim}` : null });
  }
  if (u.pathname === "/transactions") { const todos = dados(u.searchParams.get("accountId")); return Response.json({ total: todos.length, totalPages: 1, page: 1, results: todos }); }
  return Response.json({ message: "?" }, { status: 404 });
};

await import(process.argv[2] ?? "/tmp/fn-pluggy.mjs");
const pedir = async (corpo, jwt = "jwt-valido") => { const r = await H(new Request("https://x/functions/v1/pluggy", { method: "POST", headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" }, body: JSON.stringify(corpo) })); return [r.status, await r.json()]; };
let falhas = 0;
const ok = (cond, msg) => { if (!cond) { falhas++; console.log("FALHOU:", msg); } else console.log("ok -", msg); };

let [st, j] = await pedir({ acao: "status" }, "jwt-ruim");
ok(st === 401, "sem login: 401");
[st, j] = await pedir({ acao: "status" }, "jwt-outro");
ok(st === 200 && j.pronto === false, "outra pessoa: não pronto");
[st, j] = await pedir({ acao: "puxar" }, "jwt-outro");
ok(st === 403, "outra pessoa não puxa");
chamadas = [];
[st, j] = await pedir({ acao: "status" });
ok(st === 200 && j.pronto === true, "dono (e-mail sem diferença de maiúscula): pronto");
ok(!chamadas.some((c) => c.includes("pluggy.ai")), "status não chama a Pluggy");

[st, j] = await pedir({ acao: "puxar", dias: 35 });
ok(st === 200, "puxar: 200");
ok(j.contas.length === 2 && j.contas[1].tipo === "cartao" && j.contas[0].atualizado === "2026-12-18T12:00:00.000Z", "contas e data de atualização");
ok(j.conta.length === CONTA.length, "cursor juntou todas as páginas da conta");
const c = Object.fromEntries(j.conta.map((l) => [l.id, l]));
ok(c["of-a1"].v === -32.9 && c["of-a1"].d === "2026-12-10" && c["of-a1"].nome === "PADARIA BOM PAO" && c["of-a1"].tipo === null, "débito: valor negativo, data sem voltar um dia, nome da loja");
ok(c["of-a2"].metodo === "pix" && c["of-a2"].pessoa === true && c["of-a2"].nome === "MARIA DA SILVA" && c["of-a2"].d === "2026-12-11", "Pix para pessoa");
ok(c["of-a3"].tipo === "resgate" && c["of-a3"].v === 200, "resgate RDB");
ok(c["of-a6"].tipo === "deposito", "aplicação RDB");
ok(c["of-a5"].tipo === "fatura", "pagamento de fatura");
ok(c["of-a7"].tipo === "proprio", "transferência para a mesma pessoa");
ok(c["of-a8"].v === 3200 && c["of-a8"].tipo === null, "entrada fica com valor positivo");
const ordem = j.conta.map((l) => l.id);
ok(ordem.indexOf("of-a3") < ordem.indexOf("of-a4"), "no mesmo dia, resgate antes da saída (ordem do banco)");
const k = Object.fromEntries(j.cartao.map((l) => [l.id, l]));
ok(k["of-c1"].v === 45.5 && k["of-c1"].ignorar === null && k["of-c1"].nome === "IFOOD", "compra no crédito");
ok(k["of-c2"].ignorar === "parcela", "parcela fica de fora");
ok(k["of-c3"].ignorar === "entrada", "pagamento recebido fica de fora");
ok(k["of-c4"].ignorar === "tarifa", "IOF fica de fora");
ok(k["of-c5"].pendente === true && k["of-c5"].ignorar === null, "compra pendente vem marcada");
ok(chamadas.some((u) => u.includes("dateFrom=2026-") || /dateFrom=\d{4}-\d{2}-\d{2}/.test(u)), "pede desde a data");

usarV1 = true;
[st, j] = await pedir({ acao: "puxar" });
ok(st === 200 && j.conta.length === CONTA.length && j.cartao.length === CARTAO.length, "sem a lista com cursor, usa a lista por páginas");
usarV1 = false;

authOk = false;
[st, j] = await pedir({ acao: "puxar" });
ok(st === 502 && /Client ID/.test(j.erro), "segredo errado: mensagem que diz o que conferir");
authOk = true;

envs.PLUGGY_ITENS = "item-errado";
[st, j] = await pedir({ acao: "puxar" });
ok(st === 502 && /PLUGGY_ITENS/.test(j.erro), "conexão errada: mensagem que diz o que conferir");

console.log(falhas ? `\n${falhas} falha(s)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
