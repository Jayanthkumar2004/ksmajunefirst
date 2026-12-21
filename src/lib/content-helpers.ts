/**
 * Convert common YouTube URL formats into a safe privacy-enhanced embed URL.
 * Returns null if the URL is not a recognizable YouTube video link.
 */
export function getYouTubeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId: string | null = null;

    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      } else if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/embed/")[1]?.split("/")[0] ?? null;
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/shorts/")[1]?.split("/")[0] ?? null;
      } else if (parsed.pathname.startsWith("/live/")) {
        videoId = parsed.pathname.split("/live/")[1]?.split("/")[0] ?? null;
      }
    }

    if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://www.youtube-nocookie.com/embed/${videoId}`;
  } catch {
    return null;
  }
}

export function detectResourceType(fileName: string, mimeType: string): "pdf" | "ppt" | "image" | "notes" | "other" {
  const lower = fileName.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (mime.includes("pdf") || lower.endsWith(".pdf")) return "pdf";
  if (mime.includes("presentation") || mime.includes("powerpoint") || /\.pptx?$/.test(lower)) return "ppt";
  if (mime.includes("image") || /\.(jpe?g|png|webp|gif)$/.test(lower)) return "image";
  if (mime.includes("word") || /\.(docx?|txt|md)$/.test(lower)) return "notes";
  return "other";
}

export function fileTypeLabel(fileName: string, resourceType: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf") || resourceType === "pdf") return "PDF";
  if (lower.endsWith(".pptx")) return "PPTX";
  if (lower.endsWith(".ppt") || resourceType === "ppt") return "PPT";
  if (lower.endsWith(".docx")) return "DOCX";
  if (lower.endsWith(".doc")) return "DOC";
  if (/\.(jpe?g|png|webp|gif)$/.test(lower) || resourceType === "image") return "IMAGE";
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return "TEXT";
  return "FILE";
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
