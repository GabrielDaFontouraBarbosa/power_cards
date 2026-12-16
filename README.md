# Power Cards (TCG Zoeira)

Simulador de pacotes de cartas dos amigos: login pelo Discord, pacotes grátis por dia, pacotes extras pagos com moedas e coleção.
Express + React (Vite) + Drizzle + PostgreSQL.

## Como funciona

- **Pacotes**: cada pacote tem 5 cartas. Chances por carta: C 70%, R 22%, SR 7%, UR 1%. A 5ª carta é sempre R ou melhor.
- **Grátis por dia**: `FREE_PACKS_PER_DAY` (padrão 2). O dia vira à meia-noite de Brasília (`GAME_TIMEZONE`).
- **Moedas**: depois dos grátis, cada pacote custa `PACK_COST` moedas (padrão 100). As moedas vêm do bot do Discord
  (call, quests, bounty...) ou de um admin. Veja [docs/INTEGRACAO-BOT.md](docs/INTEGRACAO-BOT.md).
- **Editor** (`/admin`): quem está em `ADMIN_DISCORD_IDS` cria e edita cartas pelo próprio site:
  - arrasta, escolhe ou cola (Ctrl+V) uma imagem: ela é recortada no formato da carta e salva no banco;
  - "Importar várias imagens" cria uma carta por arquivo (nome tirado do nome do arquivo), já **desativadas**,
    pra você revisar raridade e nome e ativar;
  - carta desativada não sai mais nos pacotes, mas quem já tem continua tendo. Carta que alguém já tem não pode ser apagada;
  - aba "Jogadores e moedas": ver saldo de todo mundo e dar/tirar moedas;
  - aba "Bounties": acompanhar os bounties do Discord e decidir disputas.
- **Bounties**: pelo bot (`/bounty criar`), alguém oferece moedas por um favor; a recompensa fica guardada até
  o criador confirmar que foi feito. Regras em [docs/INTEGRACAO-BOT.md](docs/INTEGRACAO-BOT.md#bounties).

## Variáveis de ambiente

Veja `.env.example`. No Replit, ficam em **Secrets**.

| Variável | Pra quê |
|---|---|
| `DATABASE_URL` | Postgres (o Replit cria sozinho) |
| `SESSION_SECRET` | Obrigatório em produção. Texto aleatório longo |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Login com Discord |
| `PUBLIC_URL` | Endereço do site, ex. `https://power-cards.replit.app` (monta o callback do Discord) |
| `ADMIN_DISCORD_IDS` | Seu ID do Discord (e de quem mais for admin), separados por vírgula |
| `BOT_API_KEY` | Chave que o bot usa pra dar moedas. Sem ela a API do bot fica desligada |
| `FREE_PACKS_PER_DAY`, `PACK_COST`, `GAME_TIMEZONE` | Regras do jogo (opcionais) |
| `BOUNTY_MIN_REWARD`, `BOUNTY_MAX_OPEN` | Recompensa mínima e bounties em andamento por pessoa (opcionais, 10 e 5) |

Pra descobrir seu ID do Discord: Configurações → Avançado → Modo desenvolvedor, depois botão direito no seu nome → Copiar ID.
Ou entre no `/admin` logado: a página mostra seu ID.

## Discord OAuth

1. [Discord Developer Portal](https://discord.com/developers/applications) → sua aplicação → OAuth2.
2. Redirect: `https://<seu-dominio>/api/auth/callback/discord`
3. Client ID e Client Secret nos Secrets.

## Rodar

```bash
npm install
npm run db:push   # cria/atualiza as tabelas (rode de novo depois de atualizar o código)
npm run dev
```

O banco vazio ganha 40 cartas de exemplo na primeira vez. Dá pra desativar ou editar todas pelo editor.
