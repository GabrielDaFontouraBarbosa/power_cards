import { useState, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useCollection } from "@/hooks/use-collection";
import { CardItem } from "@/components/CardItem";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, SlidersHorizontal, Loader2, Library } from "lucide-react";

type RarityFilter = 'ALL' | 'C' | 'R' | 'SR' | 'UR';

export default function Collection() {
  const { data: user, isLoading: isAuthLoading } = useAuth();
  const [, setLocation] = useLocation();
  const { data: collectionData, isLoading: isCollectionLoading } = useCollection(!!user);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('ALL');

  // Protected route handling
  if (!isAuthLoading && !user) {
    setLocation("/");
    return null;
  }

  const filteredCards = useMemo(() => {
    if (!collectionData?.cards) return [];
    
    return collectionData.cards.filter(item => {
      const matchesSearch = item.card.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            item.card.setName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesRarity = rarityFilter === 'ALL' || item.card.rarity === rarityFilter;
      
      return matchesSearch && matchesRarity;
    });
  }, [collectionData, searchQuery, rarityFilter]);

  if (isAuthLoading || isCollectionLoading) {
    return (
      <div className="min-h-[calc(100vh-5rem)] flex items-center justify-center">
        <div className="flex flex-col items-center">
          <Loader2 className="w-12 h-12 text-primary animate-spin mb-4" />
          <h2 className="text-xl font-display font-bold text-muted-foreground">Loading your binder...</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full">
      
      {/* Header & Stats */}
      <div className="mb-8 sm:mb-12">
        <h1 className="text-3xl sm:text-5xl font-display font-black tracking-tight text-foreground mb-6">
          Card Binder
        </h1>
        
        {collectionData?.stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-panel p-4 rounded-2xl border-l-4 border-l-primary">
              <p className="text-sm font-medium text-muted-foreground mb-1">Total Cards</p>
              <p className="text-2xl font-display font-bold">{collectionData.stats.totalOwned}</p>
            </div>
            <div className="glass-panel p-4 rounded-2xl border-l-4 border-l-secondary">
              <p className="text-sm font-medium text-muted-foreground mb-1">Unique Cards</p>
              <p className="text-2xl font-display font-bold">{collectionData.stats.uniqueOwned}</p>
            </div>
            <div className="glass-panel p-4 rounded-2xl border-l-4 border-l-accent">
              <p className="text-sm font-medium text-muted-foreground mb-1">Packs Opened Today</p>
              <p className="text-2xl font-display font-bold">{collectionData.stats.packsOpenedToday}</p>
            </div>
            <div className="glass-panel p-4 rounded-2xl border-l-4 border-l-green-500">
              <p className="text-sm font-medium text-muted-foreground mb-1">Packs Remaining</p>
              <p className="text-2xl font-display font-bold">{collectionData.stats.remainingPacksToday}</p>
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8 items-start sm:items-center justify-between glass-panel p-4 rounded-2xl">
        <div className="relative w-full sm:w-auto sm:min-w-[300px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-5 h-5" />
          <Input 
            placeholder="Search by name or set..." 
            className="pl-10 h-12 bg-background border-2 rounded-xl focus-visible:ring-primary/20 text-base"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0">
          <SlidersHorizontal className="text-muted-foreground w-5 h-5 mr-2 hidden sm:block" />
          {(['ALL', 'C', 'R', 'SR', 'UR'] as RarityFilter[]).map(rarity => (
            <button
              key={rarity}
              onClick={() => setRarityFilter(rarity)}
              className={`px-4 py-2 rounded-full font-bold text-sm transition-all whitespace-nowrap
                ${rarityFilter === rarity 
                  ? 'bg-foreground text-background shadow-md' 
                  : 'bg-background text-muted-foreground hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
            >
              {rarity === 'ALL' ? 'All Rarities' : rarity}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {filteredCards.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
          {filteredCards.map((item) => (
            <CardItem 
              key={item.card.id} 
              card={item.card} 
              quantity={item.quantity} 
              className="hover:-translate-y-2 transition-transform duration-300"
            />
          ))}
        </div>
      ) : (
        <div className="py-24 text-center flex flex-col items-center glass-panel rounded-3xl">
          <Library className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-2xl font-display font-bold text-foreground mb-2">No cards found</h3>
          <p className="text-muted-foreground mb-6">
            {collectionData?.cards.length === 0 
              ? "Your binder is completely empty. Time to open some packs!" 
              : "No cards match your current filters."}
          </p>
          {collectionData?.cards.length === 0 && (
            <Link href="/">
              <Button size="lg" className="rounded-xl shadow-lg">Go to Shop</Button>
            </Link>
          )}
        </div>
      )}

    </div>
  );
}
