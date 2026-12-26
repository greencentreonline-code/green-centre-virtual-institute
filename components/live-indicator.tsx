interface LiveIndicatorProps {
  isLive: boolean;
}

export function LiveIndicator({ isLive }: LiveIndicatorProps) {
  return (
    <div
      className={`live-indicator ${isLive ? "is-live" : "is-inactive"}`}
      role="status"
      aria-label={isLive ? "A class is live now" : "No class is currently live"}
    >
      <span className="live-indicator-light" aria-hidden="true" />
      <span>{isLive ? "Live class" : "Class not live"}</span>
    </div>
  );
}
