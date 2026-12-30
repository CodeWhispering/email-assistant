![Assistente de E-mails](.github/banner.png)

# Assistente de E-mails

[![Testes](https://github.com/CodeWhispering/email-assistant/actions/workflows/testes.yml/badge.svg)](https://github.com/CodeWhispering/email-assistant/actions/workflows/testes.yml)

Escreva e revise e-mails em português com duas ajudas.

A primeira é uma **verificação local, sem IA**, que roda enquanto você digita e aponta o que costuma dar problema antes de enviar:

- assunto vazio ou vago (“Dúvida”), em maiúsculas ou longo demais para o celular;
- **pedido sem prazo** (“você pode revisar?”, sem dizer até quando);
- **anexo citado**: confira se anexou;
- **marcador esquecido** (`[seu nome]`, `XXX`, `{{nome}}`);
- frases e parágrafos longos;
- tom: “conforme já informado anteriormente”, palavras em MAIÚSCULAS, “!!”, desculpas demais;
- falta de saudação ou de despedida.

Cada aviso diz o porquê, e “mostrar” seleciona o trecho no texto.

A segunda é a **IA opcional** (Anthropic, qualquer API compatível com a da OpenAI, ou Ollama local) para **escrever** a partir do que você quer dizer e para **revisar** no tom escolhido (formal, neutro, cordial ou direto). A revisão mostra:

- a **diferença palavra a palavra** e a **lista de mudanças com o motivo**;
- os avisos da verificação **antes → depois**;
- um **alerta de dados novos**: números, datas, horários, valores, e-mails e links que aparecem no resultado e não estavam no seu texto. A IA é instruída a não inventar, e o app confere.

A interface é JavaScript puro com Vite; o servidor é Node.js. **Nada é guardado.** Só a sua assinatura fica no navegador, se você preencher.

![Rascunho com os avisos da verificação](screenshots/desktop.png)

> As capturas são da demonstração **sem IA**: a verificação e o rascunho por estrutura, que funcionam sem chave. O e-mail de exemplo foi escrito para o projeto, cheio de problemas de propósito.

## Sem IA também escreve

“Montar rascunho sem IA” organiza **o que você escreveu**, na ordem de um bom e-mail:

1. saudação com o nome;
2. o objetivo;
3. os pontos em lista;
4. o pedido com o prazo;
5. a despedida e a assinatura.

Ele não inventa nada: só reorganiza. O resultado é editável, verificado e pode ir para a aba Revisar.

| Escrever: rascunho por estrutura | Celular |
|---|---|
| ![Escrever](screenshots/escrever.png) | ![Celular](screenshots/mobile.png) |

## Com a IA (opcional)

Copie `.env.example` para `.env`:

```ini
IA_PROVEDOR=anthropic        # ou openai (com IA_URL) ou ollama
IA_MODELO=claude-haiku-5-5
IA_CHAVE=sua-chave           # não precisa no Ollama
```

Na aba **Escrever** você informa para quem, o objetivo, os pontos (um por linha), o pedido, o prazo, o tom e o tamanho. Quando falta algo importante, a IA usa um marcador como `[data]`, e a verificação aponta o marcador para você completar.

Na aba **Revisar** você vê o que mudou ou o texto final. Dá para copiar, **abrir no seu programa de e-mail** (`mailto:`) ou usar a versão revisada como novo rascunho.

> **Teste com as APIs reais:** a parte de IA foi testada contra um servidor que imita as APIs da Anthropic, da OpenAI e do Ollama. Ela **não foi testada aqui com as APIs reais**, porque o ambiente não tinha internet. A verificação local, o rascunho por estrutura e a diferença foram testados de verdade.

> **Privacidade:** com a IA, o texto vai para o provedor configurado. Para e-mails sensíveis, use só a verificação local ou o Ollama, que roda no seu computador.

## Como rodar

> **No Windows:** dois cliques em `iniciar.bat` instalam as dependências (só na primeira vez) e abrem o projeto com os dados de demonstração.

Requer **Node.js 22.13 ou mais novo**. Funciona no Windows, macOS e Linux.

```bash
npm install
npm run dev                    # API na porta 3060 + Vite
npm run build && npm start     # http://127.0.0.1:3060
npm run build && npm run demo  # usa a IA do .env, se houver; --sem-ia para desligar
```

Se o app ficar aberto na rede (`HOST` diferente de 127.0.0.1), defina `API_KEY` com 16 ou mais caracteres. Sem ela, o servidor não sobe.

## API

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/config` | IA (sem a chave), tons, tamanhos e limites |
| POST | `/api/verificar` | `{ assunto, corpo }` → números e avisos (com posição) |
| POST | `/api/estrutura` | `{ para, objetivo, pontos, pedido, prazo, assinatura }` → rascunho sem IA |
| POST | `/api/escrever` | o mesmo + `tom`, `tamanho` → assunto, corpo, dados novos e avisos |
| POST | `/api/revisar` | `{ assunto, corpo, tom, objetivo }` → versão revisada, diferença, mudanças, dados novos e avisos antes/depois |

## Estrutura

```
server/
  checklist.js  verificação local (com \b que entende acentos) e rascunho por estrutura
  word-diff.js  diferença palavra a palavra e proporção do que mudou
  mail-ai.js    prompts, leitura da resposta, alerta de dados novos
  app.js        rotas
```

## Testes

```bash
npm test
```

São 35 testes:

- **verificação**: e-mail bom sem avisos, acentos (“Olá”, “até amanhã”), assunto, pedido sem prazo, anexo, marcador com posição, tom, frases e parágrafos longos;
- **rascunho por estrutura** e **diferença palavra a palavra**;
- **IA**: alerta de dados novos e correção do formato;
- **API** e **interface** (jsdom).

## Licença

MIT
