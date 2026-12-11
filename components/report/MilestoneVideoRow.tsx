"use client";

import { useEffect, useState } from "react";
import type { DomainCode } from "@/lib/types";
import type { MilestoneBox } from "@/lib/scoring";
import type { MilestoneVideo } from "@/lib/types/recommendations";
import { getMilestoneVideos } from "@/lib/data/milestone-videos";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { qrImageUrl } from "@/lib/qr";
import { useFrozenReport } from "@/components/report/FrozenReportContext";
import { frozenVideosFor } from "@/lib/report-snapshot";

interface MilestoneVideoRowProps {
  /** Milestones to show a video for, lowest first (see videoMilestones()). */
  milestones: MilestoneBox[];
  domain: DomainCode;
}

function PlayIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none">
      <path d="M6 4l15 8-15 8z" />
    </svg>
  );
}

export function MilestoneVideoRow({ milestones, domain }: MilestoneVideoRowProps) {
  const [cards, setCards] = useState<{ number: number; video: MilestoneVideo }[]>([]);
  // A string, so a new array with the same boxes does not refetch.
  const key = milestones.map((m) => `${m.stageId}:${m.number}`).join(",");
  const frozen = useFrozenReport();

  useEffect(() => {
    let active = true;
    if (frozen) {
      // A frozen report keeps the cards it was given.
      const found = key
        .split(",")
        .filter(Boolean)
        .map((entry) => {
          const [stageId, number] = entry.split(":");
          const [video] = frozenVideosFor(frozen, stageId, domain);
          return video ? { number: Number(number), video } : null;
        });
      setCards(found.filter((card) => card !== null));
      return;
    }
    if (!key || !isSupabaseConfigured()) {
      setCards([]);
      return;
    }

    Promise.all(
      key.split(",").map(async (entry) => {
        const [stageId, number] = entry.split(":");
        const [video] = await getMilestoneVideos(stageId, domain);
        return video ? { number: Number(number), video } : null;
      }),
    )
      .then((found) => {
        if (active) setCards(found.filter((card) => card !== null));
      })
      .catch((err) => console.error("Failed to fetch milestone videos:", err));

    return () => { active = false; };
  }, [key, domain, frozen]);

  if (cards.length === 0) {
    return null;
  }

  const paired = cards.length > 1;

  return (
    // mt-auto pins the cards to the bottom of the competence section, so the
    // QR blocks line up from one section to the next.
    <div className="mt-auto pt-3 w-full">
      <div className="pt-2.5 border-t border-gray-200 w-full flex flex-col">
        <span className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-1">
          Milestone Activity Video{paired ? "s" : ""}
        </span>

        <div className={paired ? "flex flex-col gap-1.5" : "w-full"}>
          {cards.map(({ number, video }) => (
            <VideoCard key={number} number={number} video={video} compact={paired} />
          ))}
        </div>
      </div>
    </div>
  );
}

function VideoCard({ number, video, compact }: { number: number; video: MilestoneVideo; compact: boolean }) {
  const qrUrl = qrImageUrl(video.redirect_url);

  return (
    <div className={`w-full flex flex-row bg-white border border-gray-200 rounded-lg overflow-hidden shadow-xs relative`}>
      <div className="absolute left-0 top-0 w-1 h-full bg-[#4D1435]" />

      {/* Sharp QR code */}
      <div className={`w-[86px] sm:w-[94px] border-r shrink-0 bg-gray-50 flex flex-col items-center justify-center p-2 border-gray-200`}>
        <img
          src={qrUrl}
          alt={`Scan to watch the video for milestone ${number}`}
          className="w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] object-contain rounded-none border border-gray-200 p-0.5 bg-white mb-1 shadow-xs"
          crossOrigin="anonymous"
        />
        <span className="text-[7.5px] sm:text-[8px] font-bold text-gray-700 text-center uppercase tracking-widest leading-tight">
          Scan To Watch
        </span>
      </div>

      {/* Content and action */}
      <div className={`flex-1 ${compact ? "px-2.5 py-1.5" : "p-2.5"} flex flex-col justify-center min-w-0`}>
        <span className="text-[9px] font-extrabold uppercase tracking-wide text-[#4D1435]">
          Milestone {number}
        </span>
        <h4 className={`${compact ? "text-[11px] line-clamp-1" : "text-[12px] sm:text-[13px] line-clamp-2"} font-bold text-gray-900 leading-snug mb-1`}>
          {video.title}
        </h4>

        {video.description && !compact && (
          <p className="text-[10.5px] sm:text-[11px] text-gray-600 font-medium leading-tight line-clamp-2 mb-1.5 pr-1">
            {video.description}
          </p>
        )}

        <a
          href={video.redirect_url}
          target="_blank"
          rel="noopener noreferrer"
          className="no-print self-start inline-flex items-center gap-1.5 rounded-md bg-[#4D1435] px-3 py-1 text-[10px] sm:text-[10.5px] font-medium text-white hover:bg-[#3d102a] transition-colors shadow-xs"
        >
          <PlayIcon />
          Watch Video
        </a>

        <span className="hidden print:block text-[8px] text-gray-400 truncate max-w-full leading-tight font-medium">
          Link: {video.redirect_url}
        </span>
      </div>
    </div>
  );
}
