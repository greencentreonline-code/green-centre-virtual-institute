"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface TopicSliderProps {
  topics: string[];
}

export function TopicSlider({ topics }: TopicSliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const hasMultipleTopics = topics.length > 1;

  useEffect(() => {
    if (!hasMultipleTopics) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % topics.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [hasMultipleTopics, topics.length]);

  if (topics.length === 0) return null;

  const changeTopic = (direction: -1 | 1) => {
    setActiveIndex(
      (current) => (current + direction + topics.length) % topics.length,
    );
  };

  return (
    <div className="topic-slider">
      <div className="topic-controls" aria-label="Lecture topics">
        <button
          className="topic-control"
          type="button"
          onClick={() => changeTopic(-1)}
          aria-label="Previous topic"
          disabled={!hasMultipleTopics}
        >
          <ChevronLeft size={22} />
        </button>
        <div className="topic-track" aria-live="polite" aria-atomic="true">
          <span className="topic-title" key={activeIndex}>
            {topics[activeIndex]}
          </span>
        </div>
        <button
          className="topic-control"
          type="button"
          onClick={() => changeTopic(1)}
          aria-label="Next topic"
          disabled={!hasMultipleTopics}
        >
          <ChevronRight size={22} />
        </button>
      </div>
      {hasMultipleTopics && (
        <div className="topic-dots" aria-label="Choose a topic">
          {topics.map((topic, index) => (
            <button
              className={`topic-dot ${index === activeIndex ? "active" : ""}`}
              type="button"
              key={topic}
              aria-label={`Show ${topic}`}
              aria-current={index === activeIndex ? "true" : undefined}
              onClick={() => setActiveIndex(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
