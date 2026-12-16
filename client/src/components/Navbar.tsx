import { Link } from "wouter";
import { LogOut, Layers, PackageOpen, Wrench } from "lucide-react";
import { useAuth, useLogout } from "@/hooks/use-auth";
import { usePackStatus } from "@/hooks/use-packs";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export function Navbar() {
  const { data: user, isLoading } = useAuth();
  const logout = useLogout();
  const { data: packStatus } = usePackStatus(!!user);

  return (
    <header className="sticky top-0 z-40 w-full glass-panel border-b-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 group outline-none">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-primary to-accent flex items-center justify-center text-white shadow-lg shadow-primary/25 group-hover:scale-105 transition-transform duration-300">
            <PackageOpen size={24} className="group-hover:-rotate-12 transition-transform duration-300" />
          </div>
          <span className="font-display font-bold text-2xl tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/70">
            Power Cards
          </span>
        </Link>

        {!isLoading && (
          <div className="flex items-center gap-4">
            {user ? (
              <>
                <Link href="/collection" className="hidden sm:flex items-center gap-2 font-semibold text-muted-foreground hover:text-primary transition-colors">
                  <Layers size={20} />
                  <span>Minha coleção</span>
                </Link>
                
                {user.isAdmin && (
                  <Link href="/admin" className="flex items-center gap-2 font-semibold text-muted-foreground hover:text-primary transition-colors">
                    <Wrench size={20} />
                    <span className="hidden sm:inline">Editor</span>
                  </Link>
                )}

                {packStatus && (
                  <span
                    title="Suas moedas"
                    className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 font-bold text-sm"
                  >
                    {packStatus.coins} 🪙
                  </span>
                )}

                <div className="h-8 w-px bg-border mx-2 hidden sm:block" />

                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border-2 border-primary/20 shadow-sm">
                    <AvatarImage src={user.avatarUrl || undefined} alt={user.username} />
                    <AvatarFallback className="bg-primary/10 text-primary font-bold">
                      {user.username.substring(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-semibold hidden md:block">{user.username}</span>
                  
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    onClick={() => logout.mutate()}
                    title="Sair"
                    className="hover:bg-destructive/10 hover:text-destructive text-muted-foreground"
                  >
                    <LogOut size={20} />
                  </Button>
                </div>
              </>
            ) : (
              <a href="/api/auth/discord">
                <Button className="font-semibold rounded-full px-6 shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/30 transition-all">
                  Entrar com o Discord
                </Button>
              </a>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
