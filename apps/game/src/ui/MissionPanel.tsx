import { useEffect } from "react";
import { EventBus } from "../game/EventBus";
import { useMissionStore } from "../stores/missionStore";

// Missions list được render bởi Phaser sidebar.
// React component chỉ sync dailyMissions sang Phaser qua EventBus.
export function MissionPanel(): null {
  const dailyMissions = useMissionStore((s) => s.dailyMissions);

  useEffect(() => {
    EventBus.emit("missions-update", dailyMissions);
  }, [dailyMissions]);

  return null;
}
