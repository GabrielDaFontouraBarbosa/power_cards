import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import confetti from "canvas-confetti";
import { X, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardItem } from "./CardItem";
import type { Card } from "@shared/schema";

interface PackRevealModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: Card[] | null;
}

export function PackRevealModal({ isOpen, onClose, cards }: PackRevealModalProps) {
  const [phase, setPhase] = useState<'pack' | 'reveal'>('pack');

  useEffect(() => {
    if (isOpen) {
      setPhase('pack');
    }
  }, [isOpen]);

  const handleOpenPack = () => {
    setPhase('reveal');
    
    // Check if there are rare cards to fire confetti
    const hasRare = cards?.some(c => c.rarity === 'SR' || c.rarity === 'UR');
    
    const duration = 3000;
    const end = Date.now() + duration;

    const frame = () => {
      confetti({
        particleCount: hasRare ? 5 : 2,
        angle: 60,
        spread: 55,
        origin: { x: 0 },
        colors: ['#3B82F6', '#FACC15', '#EF4444']
      });
      confetti({
        particleCount: hasRare ? 5 : 2,
        angle: 120,
        spread: 55,
        origin: { x: 1 },
        colors: ['#3B82F6', '#FACC15', '#EF4444']
      });

      if (Date.now() < end) {
        requestAnimationFrame(frame);
      }
    };
    
    frame();
  };

  if (!isOpen || !cards) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 backdrop-blur-xl bg-background/80"
        >
          <div className="absolute inset-0 bg-gradient-to-b from-primary/10 to-transparent" />

          {/* Close Button */}
          {phase === 'reveal' && (
            <motion.button
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 2 }}
              onClick={onClose}
              className="absolute top-6 right-6 p-3 rounded-full bg-background/50 hover:bg-background shadow-lg backdrop-blur-md transition-all z-50 text-foreground"
            >
              <X size={24} />
            </motion.button>
          )}

          {phase === 'pack' ? (
            <motion.div
              className="relative cursor-pointer group flex flex-col items-center z-10"
              initial={{ scale: 0.8, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95, rotate: [-2, 2, -2, 2, 0] }}
              onClick={handleOpenPack}
            >
              <div className="w-64 h-80 sm:w-80 sm:h-96 rounded-2xl bg-gradient-to-br from-primary via-blue-500 to-accent shadow-2xl border-4 border-white/20 flex items-center justify-center overflow-hidden relative">
                {/* Shiny overlay */}
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/40 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite] pointer-events-none" />
                
                <div className="text-center p-6 text-white">
                  <Sparkles size={48} className="mx-auto mb-4 opacity-80" />
                  <h2 className="text-3xl font-display font-black tracking-wider text-shadow-sm">BOOSTER PACK</h2>
                  <p className="mt-2 text-white/80 font-medium">Click to tear open!</p>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="w-full max-w-6xl mx-auto z-10">
              <motion.div 
                className="text-center mb-8 sm:mb-12"
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
              >
                <h2 className="text-3xl sm:text-5xl font-display font-bold text-foreground">
                  Cards Revealed!
                </h2>
                <p className="text-muted-foreground mt-2 font-medium">Tap each card to flip it over.</p>
              </motion.div>

              <div className="flex flex-wrap justify-center items-center gap-4 sm:gap-6 lg:gap-8">
                {cards.map((card, i) => (
                  <motion.div
                    key={`${card.id}-${i}`}
                    initial={{ opacity: 0, scale: 0.5, y: 100 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ 
                      type: "spring",
                      stiffness: 200,
                      damping: 20,
                      delay: 0.2 + (i * 0.15) 
                    }}
                    className="w-[45%] sm:w-48 lg:w-56 flex-shrink-0"
                  >
                    <CardItem card={card} isRevealing={true} />
                  </motion.div>
                ))}
              </div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 2.5 }}
                className="mt-12 flex justify-center"
              >
                <Button 
                  size="lg" 
                  className="rounded-full px-8 text-lg font-bold shadow-lg hover:shadow-xl transition-all"
                  onClick={onClose}
                >
                  Awesome, add to Collection!
                </Button>
              </motion.div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
