import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { useLocation } from "wouter";
import { Loader2, Plus, Upload, ImagePlus, Trash2, Search, EyeOff, Users, Target } from "lucide-react";
import { RARITIES, type Card, type InsertCard, type Rarity } from "@shared/schema";
import type { AdminCard } from "@shared/routes";
import { useAuth } from "@/hooks/use-auth";
import {
  useAdminCards, useSaveCard, useDeleteCard, useUploadImage, useAdminUsers, useGrantCoins,
  useAdminBounties, useResolveBounty,
} from "@/hooks/use-admin";
import { prepareCardImage, nameFromFilename } from "@/lib/image";
import { CardItem } from "@/components/CardItem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

const RARITY_LABEL: Record<Rarity, string> = { C: "Comum", R: "Rara", SR: "Super Rara", UR: "Ultra Rara" };

type Draft = InsertCard & { id?: number; ownersCount?: number };

const emptyDraft = (setName: string): Draft => ({
  name: "",
  rarity: "C",
  flavorText: "",
  imageUrl: "",
  setName,
  active: true,
});

export default function Admin() {
  const { data: user, isLoading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && !user) setLocation("/");
  }, [isLoading, user, setLocation]);

  if (isLoading || !user) {
    return <CenteredLoader />;
  }
  if (!user.isAdmin) {
    return (
      <div className="max-w-xl mx-auto p-8 text-center">
        <h1 className="text-3xl font-display font-black mb-2">Só admin</h1>
        <p className="text-muted-foreground">
          Pra usar o editor, coloque seu ID do Discord ({user.discordId}) em <code>ADMIN_DISCORD_IDS</code> nas
          variáveis de ambiente do servidor.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full">
      <h1 className="text-3xl sm:text-5xl font-display font-black tracking-tight mb-6">Editor</h1>
      <Tabs defaultValue="cards">
        <TabsList className="mb-6">
          <TabsTrigger value="cards">Cartas</TabsTrigger>
          <TabsTrigger value="users"><Users size={16} className="mr-1" /> Jogadores e moedas</TabsTrigger>
          <TabsTrigger value="bounties"><Target size={16} className="mr-1" /> Bounties</TabsTrigger>
        </TabsList>
        <TabsContent value="cards"><CardsTab /></TabsContent>
        <TabsContent value="users"><UsersTab /></TabsContent>
        <TabsContent value="bounties"><BountiesTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function CenteredLoader() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center">
      <Loader2 className="w-10 h-10 text-primary animate-spin" />
    </div>
  );
}

// ───────── Cartas ─────────

function CardsTab() {
  const { data: cards, isLoading } = useAdminCards();
  const saveCard = useSaveCard();
  const uploadImage = useUploadImage();
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [rarity, setRarity] = useState<Rarity | "ALL">("ALL");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [importing, setImporting] = useState<{ done: number; total: number } | null>(null);
  const bulkInput = useRef<HTMLInputElement>(null);

  const sets = useMemo(() => Array.from(new Set((cards ?? []).map((c) => c.setName))), [cards]);
  const defaultSet = sets[sets.length - 1] ?? "Base Set";

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return (cards ?? []).filter(
      (c) =>
        (rarity === "ALL" || c.rarity === rarity) &&
        (c.name.toLowerCase().includes(q) || c.setName.toLowerCase().includes(q)),
    );
  }, [cards, search, rarity]);

  const counts = useMemo(() => {
    const out: Record<Rarity, number> = { C: 0, R: 0, SR: 0, UR: 0 };
    for (const c of cards ?? []) if (c.active) out[c.rarity as Rarity]++;
    return out;
  }, [cards]);

  // Várias imagens de uma vez: cada uma vira uma carta desativada (Comum), pra revisar depois.
  async function importMany(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setImporting({ done: 0, total: images.length });
    let ok = 0;
    for (const file of images) {
      try {
        const { url } = await uploadImage.mutateAsync(await prepareCardImage(file));
        await saveCard.mutateAsync({
          data: { name: nameFromFilename(file.name), rarity: "C", flavorText: "", imageUrl: url, setName: defaultSet, active: false },
        });
        ok++;
      } catch (err) {
        toast({ title: `Falhou: ${file.name}`, description: (err as Error).message, variant: "destructive" });
      }
      setImporting((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setImporting(null);
    if (ok) {
      toast({
        title: `${ok} carta(s) criada(s)`,
        description: "Elas começam desativadas. Abra cada uma, ajuste nome e raridade e ative.",
      });
    }
  }

  return (
    <div>
      <div className="glass-panel p-4 rounded-2xl mb-6 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="relative sm:min-w-[260px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input placeholder="Buscar..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex gap-1 flex-wrap">
            {(["ALL", ...RARITIES] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRarity(r)}
                className={`px-3 py-1.5 rounded-full text-sm font-bold transition-colors ${
                  rarity === r ? "bg-foreground text-background" : "bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {r === "ALL" ? `Todas (${cards?.length ?? 0})` : `${r} (${counts[r]})`}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <input
            ref={bulkInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              importMany(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <Button variant="outline" disabled={!!importing} onClick={() => bulkInput.current?.click()}>
            {importing ? (
              <><Loader2 className="animate-spin mr-2 w-4 h-4" /> {importing.done}/{importing.total}</>
            ) : (
              <><Upload className="mr-2 w-4 h-4" /> Importar várias imagens</>
            )}
          </Button>
          <Button onClick={() => setDraft(emptyDraft(defaultSet))}>
            <Plus className="mr-2 w-4 h-4" /> Nova carta
          </Button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        Só cartas <b>ativas</b> saem nos pacotes. Contagem por raridade mostra as ativas.
        {(Object.keys(counts) as Rarity[]).some((r) => counts[r] === 0) && (
          <span className="text-amber-600 dark:text-amber-400">
            {" "}Atenção: raridade sem carta ativa cai pra raridade mais próxima no sorteio.
          </span>
        )}
      </p>

      {isLoading ? (
        <CenteredLoader />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {filtered.map((c) => (
            <button
              key={c.id}
              className="text-left relative group outline-none"
              onClick={() => setDraft({ ...c, rarity: c.rarity as Rarity, flavorText: c.flavorText ?? "" })}
            >
              <div className={c.active ? "" : "opacity-40 grayscale"}>
                <CardItem card={c} className="pointer-events-none" />
              </div>
              {!c.active && (
                <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/80 text-white text-xs font-bold px-2 py-1 rounded flex items-center gap-1">
                  <EyeOff size={12} /> Desativada
                </span>
              )}
              <span className="block mt-1 text-xs text-muted-foreground text-center">
                #{c.id} · {c.ownersCount} dono(s)
              </span>
            </button>
          ))}
        </div>
      )}

      {draft && (
        <CardEditor
          key={draft.id ?? "new"}
          initial={draft}
          sets={sets}
          onClose={() => setDraft(null)}
        />
      )}
    </div>
  );
}

function CardEditor({ initial, sets, onClose }: { initial: Draft; sets: string[]; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const saveCard = useSaveCard();
  const deleteCard = useDeleteCard();
  const uploadImage = useUploadImage();
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const isNew = !draft.id;

  async function applyFile(file: File | undefined | null) {
    if (!file) return;
    try {
      const { url } = await uploadImage.mutateAsync(await prepareCardImage(file));
      setDraft((d) => ({ ...d, imageUrl: url, name: d.name || nameFromFilename(file.name) }));
    } catch (err) {
      toast({ title: "Imagem não foi", description: (err as Error).message, variant: "destructive" });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    applyFile(e.dataTransfer.files?.[0]);
  }

  // Ctrl+V com uma imagem copiada (print, imagem do navegador) também funciona.
  function onPaste(e: ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    if (item) {
      e.preventDefault();
      applyFile(item.getAsFile());
    }
  }

  async function save() {
    const { id, ownersCount: _owners, ...data } = draft;
    try {
      await saveCard.mutateAsync({ id, data: { ...data, flavorText: data.flavorText || null } });
      toast({ title: isNew ? "Carta criada" : "Carta salva" });
      onClose();
    } catch (err) {
      toast({ title: "Não salvou", description: (err as Error).message, variant: "destructive" });
    }
  }

  async function remove() {
    if (!draft.id || !confirm(`Apagar "${draft.name}" de vez?`)) return;
    try {
      await deleteCard.mutateAsync(draft.id);
      toast({ title: "Carta apagada" });
      onClose();
    } catch (err) {
      toast({ title: "Não apagou", description: (err as Error).message, variant: "destructive" });
    }
  }

  const preview: Card = {
    id: draft.id ?? 0,
    name: draft.name || "Nome da carta",
    rarity: draft.rarity,
    flavorText: draft.flavorText ?? null,
    imageUrl: draft.imageUrl || "https://placehold.co/500x700/e2e8f0/64748b?text=Sem+imagem",
    setName: draft.setName,
    active: draft.active ?? true,
    createdAt: null,
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[95vh] overflow-y-auto" onPaste={onPaste}>
        <DialogHeader>
          <DialogTitle>{isNew ? "Nova carta" : `Editar carta #${draft.id}`}</DialogTitle>
          <DialogDescription>
            Arraste uma imagem, clique pra escolher ou cole com Ctrl+V. Ela é recortada no formato da carta.
          </DialogDescription>
        </DialogHeader>

        <div className="grid sm:grid-cols-[220px_1fr] gap-6">
          <div className="space-y-3">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInput.current?.click()}
              className={`relative cursor-pointer rounded-2xl transition-all ${dragging ? "ring-4 ring-primary scale-[1.02]" : ""}`}
            >
              <CardItem card={preview} className="pointer-events-none" />
              <div className="absolute inset-0 rounded-2xl flex items-center justify-center bg-black/0 hover:bg-black/40 transition-colors group">
                {uploadImage.isPending ? (
                  <Loader2 className="w-10 h-10 text-white animate-spin" />
                ) : (
                  <ImagePlus className="w-10 h-10 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
              </div>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => { applyFile(e.target.files?.[0]); e.target.value = ""; }}
            />
            <p className="text-xs text-center text-muted-foreground">
              {draft.flavorText || "Sem texto de descrição"}
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="card-name">Nome</Label>
              <Input id="card-name" value={draft.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label>Raridade</Label>
              <div className="grid grid-cols-4 gap-2">
                {RARITIES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => set("rarity", r)}
                    className={`rounded-xl border-2 py-2 text-sm font-bold transition-colors ${
                      draft.rarity === r ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {r}
                    <span className="block text-[10px] font-medium">{RARITY_LABEL[r]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card-set">Set (coleção)</Label>
              <Input id="card-set" list="card-sets" value={draft.setName} maxLength={60} onChange={(e) => set("setName", e.target.value)} />
              <datalist id="card-sets">
                {sets.map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card-flavor">Descrição / zoeira</Label>
              <Textarea id="card-flavor" rows={3} maxLength={300} value={draft.flavorText ?? ""} onChange={(e) => set("flavorText", e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card-url">Ou link da imagem</Label>
              <Input
                id="card-url"
                placeholder="https://..."
                value={draft.imageUrl.startsWith("/api/images/") ? "" : draft.imageUrl}
                onChange={(e) => set("imageUrl", e.target.value)}
              />
              {draft.imageUrl.startsWith("/api/images/") && (
                <p className="text-xs text-muted-foreground">Usando imagem enviada ({draft.imageUrl}).</p>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <Label htmlFor="card-active">Ativa</Label>
                <p className="text-xs text-muted-foreground">Desativada não sai nos pacotes, mas quem já tem continua tendo.</p>
              </div>
              <Switch id="card-active" checked={draft.active ?? true} onCheckedChange={(v) => set("active", v)} />
            </div>

            <div className="flex flex-wrap gap-2 justify-between pt-2">
              {!isNew ? (
                (draft.ownersCount ?? 0) === 0 ? (
                  <Button variant="ghost" className="text-destructive" onClick={remove} disabled={deleteCard.isPending}>
                    <Trash2 className="w-4 h-4 mr-2" /> Apagar
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground self-center">
                    {draft.ownersCount} pessoa(s) têm essa carta: desative em vez de apagar.
                  </span>
                )
              ) : <span />}
              <div className="flex gap-2">
                <Button variant="outline" onClick={onClose}>Cancelar</Button>
                <Button onClick={save} disabled={saveCard.isPending || uploadImage.isPending}>
                  {saveCard.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  {isNew ? "Criar carta" : "Salvar"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ───────── Jogadores ─────────

function UsersTab() {
  const { data: users, isLoading } = useAdminUsers();
  const grant = useGrantCoins();
  const { toast } = useToast();
  const [amounts, setAmounts] = useState<Record<number, string>>({});

  async function give(userId: number, username: string) {
    const amount = Number.parseInt(amounts[userId] ?? "", 10);
    if (!Number.isInteger(amount) || amount === 0) {
      toast({ title: "Digite um número (negativo tira moedas)", variant: "destructive" });
      return;
    }
    try {
      const { balance } = await grant.mutateAsync({ userId, amount, reason: "Ajuste manual no editor" });
      setAmounts((a) => ({ ...a, [userId]: "" }));
      toast({ title: `${username} agora tem ${balance} 🪙` });
    } catch (err) {
      toast({ title: "Não foi", description: (err as Error).message, variant: "destructive" });
    }
  }

  if (isLoading) return <CenteredLoader />;

  return (
    <div className="glass-panel rounded-2xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="p-3">Jogador</th>
            <th className="p-3">ID do Discord</th>
            <th className="p-3 text-right">Cartas diferentes</th>
            <th className="p-3 text-right">Moedas</th>
            <th className="p-3">Dar / tirar moedas</th>
          </tr>
        </thead>
        <tbody>
          {(users ?? []).map((u) => (
            <tr key={u.id} className="border-t border-border">
              <td className="p-3 font-semibold flex items-center gap-2">
                {u.avatarUrl ? <img src={u.avatarUrl} alt="" className="w-7 h-7 rounded-full" /> : <span className="w-7 h-7 rounded-full bg-muted" />}
                {u.username}
              </td>
              <td className="p-3 font-mono text-xs text-muted-foreground">{u.discordId}</td>
              <td className="p-3 text-right">{u.uniqueCards}</td>
              <td className="p-3 text-right font-bold">{u.coins} 🪙</td>
              <td className="p-3">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => { e.preventDefault(); give(u.id, u.username); }}
                >
                  <Input
                    type="number"
                    className="w-28 h-9"
                    placeholder="100"
                    value={amounts[u.id] ?? ""}
                    onChange={(e) => setAmounts((a) => ({ ...a, [u.id]: e.target.value }))}
                  />
                  <Button size="sm" type="submit" disabled={grant.isPending}>OK</Button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {users?.length === 0 && <p className="p-6 text-center text-muted-foreground">Ninguém ainda.</p>}
    </div>
  );
}

// ───────── Bounties ─────────

const BOUNTY_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Aberto", cls: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200" },
  accepted: { label: "Em andamento", cls: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" },
  disputed: { label: "Em disputa", cls: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" },
  done: { label: "Concluído", cls: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200" },
  cancelled: { label: "Cancelado", cls: "bg-muted text-muted-foreground" },
};

function BountiesTab() {
  const [status, setStatus] = useState("active");
  const { data: list, isLoading } = useAdminBounties(status);
  const resolve = useResolveBounty();
  const { toast } = useToast();

  async function decide(id: number, payTo: "hunter" | "creator", who: string) {
    const what = payTo === "hunter" ? `pagar ${who}` : `devolver pra ${who}`;
    if (!confirm(`Bounty #${id}: ${what}?`)) return;
    try {
      await resolve.mutateAsync({ id, payTo });
      toast({ title: `Bounty #${id} resolvido` });
    } catch (err) {
      toast({ title: "Não foi", description: (err as Error).message, variant: "destructive" });
    }
  }

  return (
    <div>
      <div className="flex gap-1 flex-wrap mb-4">
        {[["active", "Em andamento"], ["disputed", "Disputas"], ["all", "Todos"]].map(([v, label]) => (
          <button
            key={v}
            onClick={() => setStatus(v)}
            className={`px-3 py-1.5 rounded-full text-sm font-bold ${status === v ? "bg-foreground text-background" : "bg-background text-muted-foreground hover:bg-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Bounties são criados pelo bot no Discord. Aqui você decide as disputas: pagar quem fez ou devolver as moedas pra quem criou.
      </p>
      {isLoading ? <CenteredLoader /> : (
        <div className="space-y-3">
          {(list ?? []).map((b) => (
            <div key={b.id} className="glass-panel rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold">#{b.id} {b.title}</span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${BOUNTY_STATUS[b.status]?.cls}`}>{BOUNTY_STATUS[b.status]?.label}</span>
                  <span className="text-sm font-bold">{b.reward} 🪙</span>
                </div>
                {b.description && <p className="text-sm text-muted-foreground mt-1 break-words">{b.description}</p>}
                <p className="text-xs text-muted-foreground mt-1">
                  Criou: <b>{b.creator.username}</b>
                  {b.hunter && <> · Aceitou: <b>{b.hunter.username}</b></>}
                  {b.resolution && <> · {b.resolution}</>}
                </p>
              </div>
              {["open", "accepted", "disputed"].includes(b.status) && (
                <div className="flex gap-2 shrink-0">
                  {b.hunter && (
                    <Button size="sm" disabled={resolve.isPending} onClick={() => decide(b.id, "hunter", b.hunter!.username)}>
                      Pagar {b.hunter.username}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => decide(b.id, "creator", b.creator.username)}>
                    Devolver pra {b.creator.username}
                  </Button>
                </div>
              )}
            </div>
          ))}
          {list?.length === 0 && <p className="p-6 text-center text-muted-foreground">Nenhum bounty aqui.</p>}
        </div>
      )}
    </div>
  );
}
