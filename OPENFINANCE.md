# Nubank pelo Open Finance (Meu Pluggy)

O Leve busca as saídas da conta e do crédito do Nubank pelo Open Finance, usando o **acesso pessoal do Meu Pluggy**, que é gratuito para ler as próprias contas. A Pluggy é a empresa autorizada que conversa com o banco; o Leve só lê o que ela entrega.

- **Só lê.** A função `pluggy` não grava nada: o app mostra a lista para conferir (a mesma da importação do extrato) e grava só o que você marcar.
- **Uma pessoa só.** O acesso pessoal é de quem criou. Só o e-mail em `PLUGGY_EMAIL` vê a opção no app.
- **Sem senha do banco.** A autorização é dada no app do Nubank e pode ser revogada lá ou no Meu Pluggy.

## 1. Conectar o Nubank no Meu Pluggy

1. Entre em https://passport.pluggy.ai/en/connections e conecte o Nubank (o app do Nubank abre para você autorizar).
2. Abra https://passport.pluggy.ai/en/acesso-api. Se pedir, confirme o CPF.
3. Crie ou escolha um time pessoal, marque a conexão do Nubank para compartilhar e toque em **Criar acesso**.
4. Copie o **Client ID** e o **Client Secret**. O secret aparece **uma vez só**.
5. Em "Conexões na API" → "Disponíveis na API", copie o **itemId** da conexão do Nubank.

O acesso pessoal não lista as conexões pela API, por isso o itemId vai num segredo.

## 2. Guardar os segredos no Supabase

Painel do Supabase → Edge Functions → **Secrets**. Crie:

| Nome | Valor |
|---|---|
| `PLUGGY_CLIENT_ID` | o Client ID |
| `PLUGGY_CLIENT_SECRET` | o Client Secret |
| `PLUGGY_ITENS` | o itemId (mais de um: separados por vírgula) |
| `PLUGGY_EMAIL` | o e-mail com que você entra no Leve |

Nunca coloque esses valores no `config.js` nem no repositório.

## 3. Publicar a função

```
npx supabase functions deploy pluggy --remote=SEU-PROJETO --use-api --yes
```

Deixe o **Verify JWT ligado** (padrão), como na função `ia`.

## 4. Usar

- Em **Ajustes → Conexões** aparece a linha **Nubank pelo Open Finance**. Tocar nela busca os últimos 35 dias e abre a lista para conferir.
- Ao abrir o app, ele olha sozinho em segundo plano (no máximo a cada 3 h por aparelho). Se houver saídas novas, avisa e a linha mostra "N novas".
- Na lista:
  - Já importados não aparecem.
  - Vêm **desmarcados**: o que parece já lançado (mesma data e valor), idas e voltas com a mesma pessoa e transferências para outra conta sua.
  - O que você deixar desmarcado não volta na próxima vez (fica guardado neste aparelho).
  - Ficam de fora: entradas, pagamento de fatura, parcelas, IOF/juros/tarifas e compras cujo nome bate com a `chave` de um fixo, como na fatura em CSV.
  - Resgate e aplicação da caixinha (RDB) viram movimentos da caixinha, e a saída logo depois de um resgate entra como paga com a caixinha.
- Ids: `of-<id da transação na Pluggy>`. Reimportar não duplica.

## Limites conhecidos

- **Atualização:** quem atualiza os dados é a Pluggy, não o Leve. A data "O banco mandou dados pela última vez…" aparece na lista. Se ficar parada, reconecte o Nubank no Meu Pluggy.
- **Pendentes:** compra pendente vem marcada como "pendente". Se o banco trocar o id ao confirmar, a confirmada aparece como "parece já lançado" (desmarcada).
- **Descrições:** os textos do Open Finance não são iguais aos do CSV. A caixinha é reconhecida por "RDB", "caixinha", "dinheiro guardado/resgatado" ou categoria de investimento da Pluggy. Se algo vier errado, ajuste `linhaConta` em `supabase/functions/pluggy/pluggy.ts`.
- **Uso pessoal:** o Meu Pluggy é para ler as próprias contas, com até 5 conexões por titular e sem garantia de funcionamento. Atender outras pessoas exigiria um plano pago da Pluggy.

## Testar sem a Pluggy

```
npx esbuild supabase/functions/pluggy/index.ts --bundle --platform=neutral --format=esm --outfile=/tmp/fn-pluggy.mjs
node testes/pluggy.mjs /tmp/fn-pluggy.mjs
```
