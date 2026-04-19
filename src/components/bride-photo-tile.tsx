"use client";

import { X } from "lucide-react";

interface BridePhotoTileProps {
  signedUrl: string | null;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

export function BridePhotoTile({
  signedUrl,
  index,
  selected,
  onSelect,
  onDelete,
}: BridePhotoTileProps) {
  return (
    <div
      className={`relative aspect-[3/4] rounded-xl overflow-hidden ${
        selected ? "ring-2 ring-accent" : ""
      }`}
    >
      {signedUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={signedUrl}
          alt={`Bride photo ${index + 1}`}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full animate-shimmer" />
      )}

      {/* Whole-tile selection hit area (behind the trash button) */}
      <button
        onClick={onSelect}
        aria-label={`Select photo ${index + 1}`}
        aria-pressed={selected}
        className="absolute inset-0 bg-transparent border-none cursor-pointer"
      />

      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        aria-label={`Delete photo ${index + 1}`}
        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer border-none z-10"
      >
        <X size={14} />
      </button>
    </div>
  );
}
