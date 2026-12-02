# InvestHub

**🔗 Link público: https://investhub10.vercel.app/**

Projeto derivado do painel em `matoseb-stack/rotina` (`web-investimentos/`). O app
Android (Jetpack Compose) está em [`android/`](android/).

Painel de investimentos com **carteira pessoal com login** (preço médio,
rentabilidade x CDI/Ibovespa/IPCA, proventos e metas de alocação),
**cotações e gráficos reais** da B3, de Wall Street
e de **criptomoedas (ao vivo, a cada 1 s)**, **central de notícias com 13
veículos** (Brasil, internacional e cripto), **resumo de IA** explicando por que
cada ativo sobe ou cai, **faixa de última hora ao vivo** e **resumo "O que você
perdeu hoje"** por tema. Visual clean e
institucional, com temas **claro e escuro**. Funciona no navegador de qualquer
laptop, PC ou celular e pode ser instalado como app (PWA).

![Ações, tema claro](docs/acoes-claro.jpg)

| Internacional (tema escuro) | Deep-dive de ação americana |
|---|---|
| ![Internacional](docs/internacional-escuro.jpg) | ![Modal NVDA](docs/modal-internacional.jpg) |

| Central de notícias | O que você perdeu hoje |
|---|---|
| ![Notícias](docs/noticias.jpg) | ![Resumo do dia](docs/resumo.jpg) |

![iPhone](docs/iphone.jpg)

## De onde vêm os dados

| O quê | Fonte | Atualização |
|---|---|---|
| Ações da B3, Ibovespa | Yahoo Finance (atraso de até 15 min) | 60 s |
| Ações e ETFs dos EUA, S&P 500, Nasdaq | Yahoo Finance | idem |
| Criptomoedas (BTC, ETH, SOL, BNB, XRP, ADA, USDT, USDC) | Coinbase WebSocket (ao vivo) + Yahoo Finance (gráficos) | **1 s** no navegador |
| Capitalização, volume 24 h, ranking, dominância do BTC | CoinGecko | 5 min |
| Dólar comercial (USD/BRL) | Yahoo Finance (`BRL=X`) | idem |
| Gráficos 1D · 5D · 1M · 6M · 1Y · ALL | Yahoo Finance (histórico real) | 5 min |
| Selic Meta, CDI, IPCA 12m | Banco Central (SGS 432, 4389, 13522) | 1 h |
| Notícias gerais | Valor, Folha, InfoMoney, Investing.com Brasil, Estadão, Bloomberg, Reuters, CNBC, FT, WSJ, CoinDesk, Cointelegraph Brasil, CriptoFácil | 5 min (o navegador consulta a cada 2 min) |
| Notícias por cripto | CoinDesk, Cointelegraph Brasil, CriptoFácil (+ busca no Google News) | 15 min |
| Resumo de IA por ativo | Claude (API da Anthropic), com cotações e manchetes reais | 30 min |
| Notícias por ação (B3) | Folha de S.Paulo (página do tópico ou busca) | idem |
| Notícias por ação (EUA) | Reuters, Bloomberg, CNBC, WSJ, FT, MarketWatch, Barron's (via Google News, em inglês) | idem |
| Carteira: qualquer ativo da B3, EUA ou cripto | Yahoo Finance (busca, cotação, histórico diário, proventos, desdobramentos) | 60 s com a aba aberta |
| Carteira: CDI, Selic, IPCA | Banco Central (SGS 12, 11 e 433) | 6 h |
| Taxas dos títulos do Tesouro | **simuladas** (o Tesouro desativou a API pública) | 1 s |

> **O loop de 1 segundo.** Cripto negocia 24 h e a Coinbase transmite cada
> negócio por WebSocket: o painel acumula os ticks e aplica tudo **uma vez por
> segundo** (um único re-render, mesmo com dezenas de negócios). A conexão
> pausa quando a aba fica em segundo plano. B3, ações americanas e dólar não
> têm fonte gratuita em tempo real (a B3 chega com até 15 min de atraso): em
> vez de inventar oscilações, o painel recarrega esses dados a cada 60 s e
> destaca cada mudança. As taxas do Tesouro, simuladas, andam a cada segundo.

Sobre os veículos:
- **Reuters** encerrou seus feeds RSS; as manchetes vêm da busca do Google
  News (`site:reuters.com`) e o link abre a matéria na Reuters.
- **CriptoFácil**: o feed RSS público parou de receber matérias no fim de
  setembro de 2026; o painel mostra as últimas (até 45 dias) e o link leva ao site.
- **CNBC** bloqueia alguns servidores; quando isso acontece, cai no mesmo
  caminho do Google News.
- **Broadcast (Estadão)** é exclusivo para assinantes do terminal; usamos o
  feed público de **Estadão Economia**.
- Se nenhum veículo responder, o painel mostra manchetes **simuladas**, com
  selo "Simulado", nunca atribuídas a um veículo real.

---

## O que tem no painel

### Minha carteira (novo)
Cada pessoa cria uma conta (e-mail e senha, link mágico por e-mail ou Google)
e acompanha a própria carteira em qualquer aparelho.

- **Lançamentos:** compras e vendas de ações, FIIs, ETFs, BDRs, ações e ETFs
  americanos e cripto (busca por ticker ou nome, preço do dia preenchido
  sozinho, dólar da data para ativos em US$); títulos de renda fixa (CDB,
  LCI/LCA, Tesouro, debêntures… em % do CDI, % da Selic, prefixado ou IPCA+);
  proventos avulsos. Várias carteiras por conta.
- **Resumo:** patrimônio, valor aplicado, lucro, rentabilidade e proventos dos
  últimos 12 meses, evolução do patrimônio x aplicado e composição.
- **Ativos:** preço médio (com taxas), cotação, variação do dia, saldo, lucro e
  % da carteira, por classe. Desdobramentos e bonificações ajustam a
  quantidade sozinhos.
- **Rentabilidade:** retorno por cotas (aportes não distorcem), comparado com
  CDI, Ibovespa e IPCA em 12 meses, no ano ou desde o início, e tabela mês a mês.
- **Proventos:** dividendos, JCP e rendimentos calculados pelo histórico de
  cada ativo e pela quantidade na data-ex; gráfico mensal, yield on cost e
  estimativa para os próximos 12 meses.
- **Alocação:** gráficos por classe e por ativo, metas por classe e sugestão
  de onde colocar o próximo aporte.

Sem o Supabase configurado, a aba funciona no modo "neste navegador" (sem
login). Quando o login é ativado, quem já tinha dados no navegador pode
importá-los para a conta com um clique.

### Topo fixo
- **Faixa de última hora (LIVE FEED / AO VIVO):** manchetes de alto impacto,
  macro e cripto de todos os veículos, deslizando continuamente e
  recarregadas a cada 2 min; itens que chegaram desde a última leitura ganham
  o selo **NOVO**.
  - Selo vermelho **BREAKING** para alto impacto nas últimas 2 h.
  - Selo amarelo **MACRO ALERT** para Copom, Fed, câmbio, inflação e fiscal.
  - Selo laranja **CRIPTO ALERT** para bitcoin, ETFs de cripto, hacks e liquidações.
  - Pausa ao passar o mouse ou focar, e vira rolagem manual com "reduzir movimento".
- **"O que você perdeu hoje":** abre sozinho na primeira visita do dia e pelo
  botão **Resumo do dia**. Organizado em **Macroeconomia, B3, Mercado
  americano e Cripto**, cada tema com números reais e a manchete mais
  relevante do momento (sem repetir manchete entre temas).
- **Faixa de mercado:** Ibovespa, S&P 500, Nasdaq, dólar e Bitcoin (24 h).

### Ações (B3)
Grid com as 15 principais ações, maiores altas e baixas, e um modal com
gráfico real, estatísticas do dia e notícias da Folha.

### Internacional (novo)
- **Big Techs:** AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA.
- **ETFs globais:** SPY, QQQ, DIA, VOO, IVV, BND.
- Cada card mostra logo, preço em **US$**, variação e o valor **aproximado em
  R$** pelo dólar do momento.
- O modal tem gráfico real, estatísticas e notícias da imprensa global
  (em inglês, com o nome de cada veículo).

### Criptomoedas (novo)
- **Cards:** BTC, ETH, SOL, BNB, XRP, ADA e as stablecoins USDT e USDC, com
  logo, preço em US$, valor aproximado em R$, variação em 24 h e selo de
  momento (verde/vermelho, com brilho sutil em movimentos de 3% ou mais).
- **Topo da aba:** dominância do BTC, valor total do mercado cripto e dólar.
- **Modal:** gráfico real 1D (24 h) · 5D · 1M · 6M · 1Y · ALL, capitalização,
  volume em 24 h, dominância do BTC, máxima/mínima 24 h, ranking, resumo de IA
  e notícias da moeda (CoinDesk, Cointelegraph Brasil, CriptoFácil).

### Resumo de IA (todas as abas)
No modal de cada ativo, um card explica **por que ele está subindo ou caindo**,
cruzando a variação com o índice de referência, os pares do setor e as
manchetes recentes (com link para cada fonte). Com `ANTHROPIC_API_KEY`
configurada o texto é escrito pelo Claude; sem a chave aparece um resumo
automático montado só com os números.

### Tesouro Direto
Selic, IPCA+ e Prefixado por coluna, com Selic/CDI/IPCA reais no topo.

### Central de Notícias
- **Filtros por tema:** Todas · Macro & Política · B3 / Ações · EUA & Global ·
  Cripto · Renda Fixa / Câmbio.
- **Filtro por veículo:** selos com o ícone oficial de cada site, separados em
  Brasil, Internacional e Cripto.
- **Cards:** veículo, "há X min", categoria, **nível de impacto** (alto,
  médio ou neutro, por palavras-chave da manchete) e link para a matéria
  original em nova aba.

---

## 🚀 Publicar e manter o link no ar

### Vercel (cotações a cada minuto)
1. Em **vercel.com**, entre com o GitHub e clique em **Add New… → Project → `investhub`**.
2. Deixe **Root Directory** na raiz (Next.js é detectado sozinho).
3. Clique em **Deploy**.

Na Vercel o servidor revalida cotações a cada 60 s, gráficos e notícias a
cada 5 min, sem rebuild. Cada `git push` na `main` atualiza a produção sozinho.

### 🔐 Ativar o login da carteira (Supabase, plano gratuito)
1. Em **supabase.com**, crie uma conta e um projeto (*New project*; região
   **South America (São Paulo)**). Guarde a senha do banco.
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo de
   [`supabase/migrations/20261202000000_carteira.sql`](supabase/migrations/20261202000000_carteira.sql)
   e clique em **Run**. Isso cria as tabelas e as regras que garantem que cada
   pessoa só veja a própria carteira.
3. Em **Authentication → URL Configuration**:
   - **Site URL:** `https://investhub10.vercel.app`
   - **Redirect URLs:** `https://investhub10.vercel.app/**` (e, para testes
     locais, `http://localhost:3000/**`).
4. Em **Project Settings → API** (ou *Connect*), copie a **Project URL** e a
   chave **anon public** (também chamada *publishable key*). Nunca use a
   chave `service_role` no site.
5. Na Vercel, em **Settings → Environment Variables**, crie:
   - `NEXT_PUBLIC_SUPABASE_URL` = a Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = a chave anon/publishable

   Depois vá em **Deployments → ⋯ → Redeploy**.
6. **E-mails:** o Supabase envia confirmação de cadastro, link mágico e
   recuperação de senha, mas o envio gratuito é limitado a poucos e-mails por
   hora. Para abrir o site ao público, configure um SMTP próprio em
   **Authentication → Emails → SMTP Settings** (ex.: Resend, Brevo).
7. **Login com Google (opcional):** em **Authentication → Sign In / Providers →
   Google**, cole o Client ID e o Secret criados no Google Cloud (a página do
   Supabase mostra a URL de callback para cadastrar lá). Depois crie
   `NEXT_PUBLIC_AUTH_GOOGLE=1` na Vercel e faça um redeploy.

**Resumo de IA:** em *Settings → Environment Variables*, crie
`ANTHROPIC_API_KEY` (chave de console.anthropic.com) e faça um redeploy.
Opcionais: `INSIGHT_MODEL` (modelo do Claude) e `INSIGHT_TTL_MINUTES`.


### Instalar como app no celular
- **iPhone (Safari):** Compartilhar → **Adicionar à Tela de Início**.
- **Android (Chrome):** menu ⋮ → **Instalar app**.

---

## Rodando localmente

```bash
npm install
npm run dev                 # http://localhost:3000
npm run build && npm start  # produção com servidor (igual à Vercel)
npm test                    # testes dos cálculos da carteira
```

Para testar o login localmente, crie um `.env.local` com
`NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` do seu projeto.

Em redes que exigem proxy HTTP, rode com `NODE_USE_ENV_PROXY=1` (Node 22+).
Sem isso, o `fetch` do Node ignora o proxy e cotações e notícias caem no modo
de reserva.

Stack: Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Recharts 3 ·
framer-motion · TypeScript.

## Como funciona por dentro

- **Dados no servidor:** os *Route Handlers* em `src/app/api/` buscam Yahoo,
  Banco Central e os veículos com cache (`revalidate`). O navegador nunca
  chama essas fontes direto (sem CORS). O InvestHub publica só na Vercel: a
  carteira precisa de rotas dinâmicas, que não existem num site estático.

  | Rota | Conteúdo |
  |---|---|
  | `/api/market/quotes.json` | B3, EUA, ETFs, índices, dólar e macro do BCB |
  | `/api/market/history/<TICKER>.json` | as 6 séries do gráfico |
  | `/api/news.json` | central com os 10 veículos, sem duplicatas |
  | `/api/asset-news/<TICKER>.json` | notícias do ativo |
  | `/api/portfolio/search?q=` | busca de ativos (B3, EUA, cripto) |
  | `/api/portfolio/quotes?s=` | cotação atual dos ativos da carteira e do dólar |
  | `/api/portfolio/history?s=&from=` | fechamentos, proventos e desdobramentos |
  | `/api/portfolio/benchmarks?from=` | CDI, Selic, IPCA, Ibovespa e dólar |

- **Carteira:** login e dados no Supabase (Auth + Postgres com Row Level
  Security; o navegador usa só a chave pública). Os cálculos ficam em
  `src/lib/portfolio/calc.ts`, sem rede nem React, cobertos por `npm test`.

- **Estado no cliente:** três *stores* externos (`useSyncExternalStore`):
  - cotações reais, recarregadas a cada 60 s;
  - notícias, a cada 5 min, num único fetch compartilhado pela faixa de última
    hora, pelo resumo e pela aba de notícias;
  - Tesouro simulado, a 1 s.

  Os seletores fazem cada componente re-renderizar só quando o seu dado muda.
  Os stores pausam com a aba oculta.
- **Faixa de última hora leve:** animação só de `transform` (GPU), duas cópias
  do trilho para o loop sem salto e nenhum re-render por tick de preço.
- **Temas:** tokens CSS em `globals.css` (`:root` claro, `[data-theme="dark"]`
  escuro), inclusive `--ticker-bg`, `--breaking` e `--warn` da faixa de última
  hora. O gráfico (SVG do Recharts) recebe as cores do tema em JS.

```
src/
├── app/api/        market/quotes.json · market/history/[file] · news.json · asset-news/[file]
├── components/
│   ├── layout/       BreakingNewsBar · AppHeader · MarketStrip · BottomNav
│   ├── briefing/     MissedTodayModal
│   ├── stocks/       StocksPanel · StockCard · StockModal · StockChart · AssetNews
│   ├── international/InternationalPanel
│   ├── treasury/     TreasuryPanel
│   ├── news/         NewsPanel · SourceSeal · ImpactBadge
│   └── ui/           StockLogo · LivePrice · ChangeChip · Sparkline · Icon
├── hooks/          useMarketData · useNewsFeed · useStockHistory · useAssetNews · useNow
└── lib/
    ├── market/       real/ (Yahoo, BCB) · seeds · store · logos · simulator
    ├── news/         sources · aggregate · rss · classify · companies · global-assets · store
    ├── briefing.ts   resumo "O que você perdeu"
    └── theme.ts · format.ts · tabs.ts · base-path.ts
```
