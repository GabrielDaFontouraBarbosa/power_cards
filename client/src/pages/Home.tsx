import { useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { usePackStatus, useOpenPack } from "@/hooks/use-packs";
import { PackRevealModal } from "@/components/PackRevealModal";
import { Button } from "@/components/ui/button";
import { Package, ArrowRight, Loader2 } from "lucide-react";
import type { Card } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

export default function Home() {
  const { data: user, isLoading: isAuthLoading } = useAuth();
  const { data: packStatus, isLoading: isPackStatusLoading } = usePackStatus(!!user);
  const openPackMutation = useOpenPack();
  const { toast } = useToast();
  
  const [revealedCards, setRevealedCards] = useState<Card[] | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleOpenPack = () => {
    if (!packStatus || packStatus.remaining <= 0) {
      toast({
        title: "Out of packs!",
        description: "You've opened all your daily packs. Come back tomorrow!",
        variant: "destructive",
      });
      return;
    }

    openPackMutation.mutate(undefined, {
      onSuccess: (data) => {
        setRevealedCards(data.cards);
        setIsModalOpen(true);
      },
      onError: (err) => {
        toast({
          title: "Error",
          description: err.message,
          variant: "destructive",
        });
      }
    });
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    // Slight delay before clearing to allow exit animation
    setTimeout(() => setRevealedCards(null), 300);
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] flex flex-col">
      <main className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-4xl mx-auto w-full">
        
        <div className="mb-8">
          <div className="inline-flex items-center justify-center p-3 bg-primary/10 rounded-3xl text-primary mb-6 ring-4 ring-primary/5">
            <Package size={48} strokeWidth={1.5} />
          </div>
          <h1 className="text-5xl sm:text-7xl font-display font-black tracking-tight text-foreground mb-4">
            Collect. Trade. <br/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">Dominate.</span>
          </h1>
          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto font-medium">
            Open daily digital booster packs, build your dream collection, and show off your rarest finds to the world.
          </p>
        </div>

        {isAuthLoading ? (
          <div className="py-12 flex flex-col items-center">
            <Loader2 className="animate-spin text-primary w-10 h-10 mb-4" />
            <p className="text-muted-foreground font-medium">Loading your profile...</p>
          </div>
        ) : !user ? (
          <div className="glass-panel p-8 rounded-3xl w-full max-w-md mx-auto mt-4">
            <h3 className="font-display font-bold text-2xl mb-2">Ready to start?</h3>
            <p className="text-muted-foreground mb-6">Login securely with Discord to claim your first pack.</p>
            <a href="/api/auth/discord" className="block w-full">
              <Button size="lg" className="w-full text-lg h-14 rounded-xl shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/40 transition-all font-bold">
                Login with Discord
              </Button>
            </a>
          </div>
        ) : (
          <div className="w-full max-w-lg mx-auto space-y-6 mt-4">
            
            {/* Pack Opening Card */}
            <div className="glass-panel p-8 rounded-3xl border-2 border-primary/10 relative overflow-hidden">
              <div className="absolute -top-24 -right-24 w-48 h-48 bg-primary/10 rounded-full blur-3xl" />
              
              <h3 className="font-display font-bold text-2xl mb-1 relative z-10">Daily Booster Packs</h3>
              
              {isPackStatusLoading ? (
                <div className="h-6 w-32 bg-muted rounded animate-pulse my-4" />
              ) : (
                <p className="text-muted-foreground font-medium mb-6 relative z-10">
                  You have <strong className="text-foreground">{packStatus?.remaining || 0}</strong> packs remaining today.
                </p>
              )}

              <Button 
                onClick={handleOpenPack}
                disabled={openPackMutation.isPending || (packStatus?.remaining === 0)}
                size="lg"
                className="w-full text-lg h-16 rounded-2xl shadow-xl shadow-primary/30 hover:-translate-y-1 hover:shadow-2xl hover:shadow-primary/40 transition-all duration-300 font-bold bg-gradient-to-r from-primary to-blue-500 text-white border-0 relative overflow-hidden group"
              >
                <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                {openPackMutation.isPending ? (
                  <>
                    <Loader2 className="animate-spin mr-2" /> Tearing Wrapper...
                  </>
                ) : packStatus?.remaining === 0 ? (
                  "Out of Packs"
                ) : (
                  "Open a Pack Now!"
                )}
              </Button>
            </div>

            <Link href="/collection" className="block">
              <div className="glass-panel p-6 rounded-2xl flex items-center justify-between group hover:bg-slate-50/50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-secondary/20 flex items-center justify-center text-secondary-foreground">
                    <Layers size={24} />
                  </div>
                  <div className="text-left">
                    <h4 className="font-bold text-foreground font-display text-lg">My Collection</h4>
                    <p className="text-sm text-muted-foreground">View all your obtained cards</p>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center shadow-sm group-hover:translate-x-1 transition-transform">
                  <ArrowRight size={20} className="text-primary" />
                </div>
              </div>
            </Link>

          </div>
        )}
      </main>

      <PackRevealModal 
        isOpen={isModalOpen} 
        onClose={handleCloseModal} 
        cards={revealedCards} 
      />
    </div>
  );
}
