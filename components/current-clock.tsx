"use client";

import { useEffect, useState } from "react";

export function CurrentClock() {
  const [value, setValue] = useState("");

  useEffect(() => {
    const update = () => {
      setValue(
        new Intl.DateTimeFormat("en-NG", {
          timeZone: "Africa/Lagos",
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date()),
      );
    };
    update();
    const timer = window.setInterval(update, 30000);
    return () => window.clearInterval(timer);
  }, []);

  return <span className="current-clock" suppressHydrationWarning>{value || "Africa/Lagos"}</span>;
}
