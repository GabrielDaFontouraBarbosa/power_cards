import { useState } from "react";
import { motion } from "framer-motion";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Card } from "@shared/schema";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface CardItemProps {
  card: Card;
  quantity?: number;
  className?: string;
  isRevealing?: boolean;
}

export function CardItem({ card, quantity, className, isRevealing = false }: CardItemProps) {
  const [isFlipped, setIsFlipped] = useState(!isRevealing);

  // Determine rarity colors and effects
  const isSR = card.rarity === 'SR';
  const isUR = card.rarity === 'UR';
  const isRare = card.rarity === 'R' || isSR || isUR;

  const handleFlip = () => {
    if (isRevealing && !isFlipped) {
      setIsFlipped(true);
    }
  };

  const RarityBadge = () => (
    <div className={cn(
      "absolute bottom-2 left-2 px-2 py-0.5 rounded-md font-bold text-xs shadow-md backdrop-blur-md z-20 border",
      card.rarity === 'C' && "bg-slate-200/90 text-slate-700 border-slate-300",
      card.rarity === 'R' && "bg-amber-300/90 text-amber-900 border-amber-400",
      isSR && "bg-fuchsia-400/90 text-white border-fuchsia-300",
      isUR && "bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 text-white border-white/50"
    )}>
      {card.rarity}
    </div>
  );

  return (
    <div className={cn("relative card-3d-wrapper w-full", className)}>
      <motion.div
        className="w-full aspect-[2.5/3.5] relative cursor-pointer"
        initial={false}
        animate={{ rotateY: isFlipped ? 0 : 180 }}
        transition={{ duration: 0.6, type: "spring", stiffness: 260, damping: 20 }}
        style={{ transformStyle: "preserve-3d" }}
        onClick={handleFlip}
      >
        {/* FRONT OF CARD */}
        <div 
          className="absolute inset-0 w-full h-full rounded-xl sm:rounded-2xl overflow-hidden shadow-xl border-4 border-white/80 dark:border-slate-800 bg-white"
          style={{ backfaceVisibility: "hidden" }}
        >
          {isSR && <div className="card-holo" />}
          {isUR && <div className="card-rainbow" />}
          
          <img 
            src={card.imageUrl} 
            alt={card.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
          
          <div className="absolute top-0 left-0 right-0 p-3 bg-gradient-to-b from-black/60 to-transparent z-20">
            <h3 className="text-white font-display font-bold text-lg leading-tight text-shadow-sm truncate">
              {card.name}
            </h3>
            <p className="text-white/80 text-xs font-medium truncate">{card.setName}</p>
          </div>
          
          <RarityBadge />

          {quantity !== undefined && quantity > 1 && (
            <div className="absolute -top-3 -right-3 z-30 bg-foreground text-background font-display font-bold text-sm w-8 h-8 rounded-full flex items-center justify-center shadow-lg border-2 border-background">
              x{quantity}
            </div>
          )}
        </div>

        {/* BACK OF CARD */}
        <div 
          className="absolute inset-0 w-full h-full rounded-xl sm:rounded-2xl overflow-hidden shadow-xl border-4 border-slate-300 dark:border-slate-700 bg-slate-100 flex items-center justify-center"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
        >
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-primary to-accent opacity-50 flex items-center justify-center shadow-inner">
            <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm" />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
