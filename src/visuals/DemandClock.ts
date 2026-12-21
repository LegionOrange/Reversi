import { useEffect } from "react";
import { addEffect, addTail, useThree } from "@react-three/fiber";
import { resetDemandClock } from "./motion";

/**
 * R3F reads Clock.getDelta only for invalidated frames. Reset the clock at the
 * start of each new render period so idle time cannot snap damping to its end.
 * The app has one Canvas root; addTail marks when that root's loop has stopped.
 */
export function DemandClock() {
  const clock = useThree((state) => state.clock);

  useEffect(() => {
    let running = false;
    const removeTail = addTail(() => { running = false; });
    const removeEffect = addEffect((timestamp) => {
      if (running) return;
      running = true;
      resetDemandClock(clock, timestamp);
    });
    return () => {
      removeEffect();
      removeTail();
    };
  }, [clock]);

  return null;
}
