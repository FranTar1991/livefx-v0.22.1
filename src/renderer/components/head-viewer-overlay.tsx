import React, { useEffect, useState } from "react";

export interface HeadViewerInfo {
  id: string;
  username: string;
  avatarUrl?: string;
}

export interface HeadViewerOverlayProps {
  anchor: { left: number; top: number; width: number } | null;
  viewer: HeadViewerInfo | null;
}

/**
 * Renders the latest joining TikTok viewer's profile picture and name
 * pinned above the streamer's head for a couple of seconds.
 */
export function HeadViewerOverlay({ anchor, viewer }: HeadViewerOverlayProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [viewer?.id, viewer?.avatarUrl]);

  if (!viewer || !anchor) return null;

  const avatarSize = Math.max(54, Math.min(116, Math.round(anchor.width * 0.72)));

  return (
    <div
      className="head-viewer-badge"
      key={viewer.id}
      style={{ left: `${anchor.left}px`, top: `${anchor.top}px` }}
      aria-label={`${viewer.username} joined`}
    >
      <div className="head-viewer-avatar-ring" style={{ width: avatarSize, height: avatarSize }}>
        {viewer.avatarUrl && !imageFailed ? (
          <img
            className="head-viewer-avatar"
            src={viewer.avatarUrl}
            alt={viewer.username}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="head-viewer-fallback">{viewer.username.slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      <div className="head-viewer-name">{viewer.username}</div>
    </div>
  );
}
