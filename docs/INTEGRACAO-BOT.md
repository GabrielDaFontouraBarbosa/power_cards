# Integração com o bot Fonterector

O Power Cards guarda o **saldo de moedas** de todo mundo (no Postgres, com extrato).
O bot do Discord só **avisa** quando alguém ganha moedas: ficou na call, completou quest, terminou bounty.
Assim existe uma conta só, e o site e o bot nunca discordam do saldo.

```
membro na call / quest / bounty
        │
   bot Fonterector ──POST /api/bot/coins──▶ Power Cards (saldo + extrato)
                                                   │
                                  jogador gasta abrindo pacote no site
```

O bot roda no seu PC e só faz chamadas **pra fora** (pro endereço do Replit). Não precisa abrir porta nem túnel.

## Autenticação

1. Gere uma chave: `openssl rand -hex 32` (ou `python -c "import secrets; print(secrets.token_hex(32))"`).
2. Coloque em `BOT_API_KEY` nos Secrets do Replit **e** no `discord.json` do bot (ex.: `"power_cards_key": "..."`).
3. Toda chamada manda `Authorization: Bearer <chave>`.

Se a chave vazar, troque nos dois lugares. Quem tem a chave consegue dar moedas pra qualquer um.

## Endpoints

### `POST /api/bot/coins`: dar (ou tirar) moedas

```json
{
  "discordId": "123456789012345678",
  "username": "Victor",
  "amount": 50,
  "reason": "30 min na call",
  "idempotencyKey": "call:123456789012345678:2026-12-15:14"
}
```

- `amount`: inteiro; negativo tira moedas (nunca deixa o saldo abaixo de 0: responde 409).
- `username`: opcional. Usado se a pessoa ainda não entrou no site.
- Quem **nunca logou no site** ganha um pré-cadastro e vai juntando moedas. Quando logar com o Discord, já estão lá.
- `idempotencyKey`: opcional, mas **use sempre**. Se o bot cair e repetir a mesma chamada, a recompensa não é dada duas vezes
  (resposta vem com `"duplicate": true`). Monte a chave com o que torna a recompensa única: `quest:<id>:<usuario>`,
  `bounty:<id>`, `call:<usuario>:<data>:<bloco>`.

Resposta: `{ "discordId": "...", "balance": 300, "duplicate": false }`

### `GET /api/bot/users/<discordId>`: consultar

Resposta: `{ "registered": true, "username": "Victor", "coins": 300, "uniqueCards": 17, "totalCards": 20 }`.
Bom pra um `/saldo` ou `/perfil` no Discord.

## Bounties

Um membro oferece moedas por um favor ou serviço; outro aceita, faz, e recebe. A regra mora em `server/bounties.ts`.

```
open ──aceitar──▶ accepted ──criador confirma──▶ done        (recompensa vai pra quem fez)
 │                  │  ▲
 │                  │  └─ quem aceitou desiste ─▶ volta pra open
 │                  └──disputa (criador ou quem aceitou)──▶ disputed ──admin no site──▶ done ou cancelled
 └─criador cancela─▶ cancelled                    (recompensa volta pro criador)
```

- A recompensa **sai da conta do criador na hora** e fica num cofre. Ninguém promete moeda que não tem.
- Depois que alguém aceitou, o criador **não cancela sozinho** (senão pedia o favor e pegava as moedas de volta).
  Se der ruim, qualquer um dos dois abre disputa e um admin decide em `/admin` → Bounties.
- Limites: recompensa mínima `BOUNTY_MIN_REWARD` (10), no máximo `BOUNTY_MAX_OPEN` (5) bounties em andamento por pessoa.
- Ninguém aceita o próprio bounty; se dois aceitam ao mesmo tempo, só um fica.

Endpoints (todos com `Authorization: Bearer <BOT_API_KEY>`; quem age vai no corpo como `{ "discordId", "username" }`):

| Método e caminho | O que faz |
|---|---|
| `POST /api/bot/bounties` | cria: `{ creator, title, description?, reward, createKey? }` (createKey evita cobrar duas vezes) |
| `GET /api/bot/bounties?status=active\|all\|open\|...&discordId=&limit=` | lista (`discordId` = criados ou aceitos pela pessoa) |
| `GET /api/bot/bounties/<id>` | um bounty |
| `POST /api/bot/bounties/<id>/accept` | aceitar |
| `POST /api/bot/bounties/<id>/abandon` | quem aceitou desiste |
| `POST /api/bot/bounties/<id>/complete` | criador confirma (paga quem fez) |
| `POST /api/bot/bounties/<id>/cancel` | criador cancela enquanto aberto (devolve) |
| `POST /api/bot/bounties/<id>/dispute` | criador ou quem aceitou abre disputa |

Erros voltam com status (400, 403, 404, 409) e `{ "message": "..." }` em português, pronto pra mostrar no Discord.

## No bot Fonterector

Já está pronto no repositório `fonterector`: `moedas.py` (call + `/saldo`) e `bounty.py` (`/bounty`), seção "Moedas do Power Cards" do README de lá.
Basta pôr `power_cards_url` e `power_cards_key` no `discord.json`. O código abaixo é um resumo do que ele faz.

## Código pro `bot.py`

Usa só `urllib`, que o bot já importa, então não precisa instalar nada.

```python
import datetime as dt
import json
import urllib.error
import urllib.request

POWER_CARDS = "https://SEU-REPLIT.replit.app"   # ou cfg["power_cards_url"]

def _power_cards(cfg, metodo, caminho, corpo=None):
    req = urllib.request.Request(
        POWER_CARDS + caminho,
        method=metodo,
        data=json.dumps(corpo).encode() if corpo is not None else None,
        headers={
            "Authorization": f"Bearer {cfg['power_cards_key']}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"erro": e.code, **json.loads(e.read() or b"{}")}

async def dar_moedas(cfg, membro, quantia, motivo, chave=None):
    # urllib bloqueia: roda numa thread pra não travar o bot
    return await asyncio.to_thread(_power_cards, cfg, "POST", "/api/bot/coins", {
        "discordId": str(membro.id),
        "username": membro.display_name,
        "amount": quantia,
        "reason": motivo,
        "idempotencyKey": chave,
    })

async def saldo(cfg, membro):
    return await asyncio.to_thread(_power_cards, cfg, "GET", f"/api/bot/users/{membro.id}")
```

### Moedas por tempo na call

Exemplo: 10 moedas a cada 10 minutos na call, com pelo menos mais uma pessoa (sozinho não conta), sem estar mutado
pelo próprio fone (`self_deaf`) e fora do canal de AFK. Precisa de `intents.voice_states = True` e `intents.members = True`
(este também precisa ser ligado no Developer Portal → Bot → Server Members Intent).

```python
MOEDAS_POR_BLOCO = 10
BLOCO_MIN = 10

def conta_na_call(membro) -> bool:
    v = membro.voice
    if not v or not v.channel or v.self_deaf or v.deaf:
        return False
    if membro.guild.afk_channel and v.channel.id == membro.guild.afk_channel.id:
        return False
    outros = [m for m in v.channel.members if not m.bot and m.id != membro.id]
    return len(outros) >= 1

# dentro da classe do bot: um loop que roda a cada BLOCO_MIN minutos
async def pagar_call(self):
    while True:
        await asyncio.sleep(BLOCO_MIN * 60)
        agora = dt.datetime.now()
        bloco = f"{agora:%Y-%m-%d}:{(agora.hour * 60 + agora.minute) // BLOCO_MIN}"
        for guild in self.guilds:
            for canal in guild.voice_channels:
                for membro in canal.members:
                    if not membro.bot and conta_na_call(membro):
                        await dar_moedas(self.cfg, membro, MOEDAS_POR_BLOCO,
                                         f"{BLOCO_MIN} min na call",
                                         chave=f"call:{membro.id}:{bloco}")
```

A chave inclui o bloco de 10 minutos, então reiniciar o bot no meio não paga duas vezes o mesmo bloco.

## Próximos passos (ideias, nada disso existe ainda)

Uma ordem que faz sentido, do mais fácil pro mais trabalhoso:

1. ~~**Moedas por call + `/saldo`**~~ feito.
2. **Quests diárias/semanais** no bot: "jogue 1 partida de Fonterector", "fique 1h na call", "abra 3 pacotes".
   Pra quests sobre o Power Cards, o site pode ganhar um endpoint `GET /api/bot/users/<id>/stats` (pacotes abertos hoje etc.).
3. ~~**Bounty**~~ feito (seção acima). Ideia original: `/bounty criar descrição recompensa` → o criador **paga a recompensa na hora** (vai pra um "cofre"),
   alguém aceita, o criador confirma que foi feito, e o cofre vai pro executor. Cancelou antes de alguém aceitar → devolve.
   Isso precisa de tabelas de bounty no Power Cards e endpoints `/api/bot/bounties/...` (sem isso, um bug no bot criaria moedas do nada).
   Vale ter um limite de bounties abertas por pessoa e um admin que resolve disputa.
4. **Perfil personalizável**: bio, cor, carta favorita em destaque, "vitrine" com 3 cartas, título comprado com moedas.
   Aparece no site (`/u/<nome>`) e no `/perfil` do bot (pode ser uma imagem gerada).
5. **RetroArch / atividade**: o RetroArch já tem "Discord Rich Presence" (Configurações → Usuário → Discord),
   que mostra o jogo no seu perfil do Discord. O bot consegue **ler** isso com `intents.presences = True`
   (`membro.activities`) e dar quest tipo "jogue 30 min de qualquer jogo retrô hoje". É o caminho mais simples:
   não precisa de conta separada nem de integração com RetroArch, só que cada um ative o Rich Presence.
   Uma conta própria com conquistas de verdade seria pelo [RetroAchievements](https://retroachievements.org), que tem API pública.
