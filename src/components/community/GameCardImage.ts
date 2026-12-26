import type { CommunityShareSelection } from "./communityShareCardModel";

// Draw only the preview projection. No screenshots, external resources, player
// identifiers, URL or hidden DOM text enter the exported file.
export async function saveCardImage({ preview }: CommunityShareSelection) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 360 + 108 * preview.rows.length;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("IMAGE_FAILED");
  ctx.fillStyle = "#f4f5ff";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = "#4734c5";
  ctx.fillRect(0,0,canvas.width,14);
  ctx.font = "bold 38px system-ui, sans-serif";
  ctx.fillText("brawloop",64,88);
  ctx.fillStyle = "#171836";
  ctx.font = "bold 58px system-ui, sans-serif";
  ctx.fillText(preview.title,64,190,950);
  ctx.fillStyle = "#47496b";
  ctx.font = "30px system-ui, sans-serif";
  ctx.fillText(preview.capturedAtLabel + "  " + preview.capturedAtText,64,254,950);
  preview.rows.forEach(({ label, value },index) => {
    const y = 306 + 108 * index;
    ctx.fillStyle = "#fff";
    ctx.fillRect(48,y,984,102);
    ctx.fillStyle = "#494877";
    ctx.font = "32px system-ui, sans-serif";
    ctx.fillText(label,76,y+63,300);
    ctx.fillStyle = "#19173d";
    ctx.font = "bold 38px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(value,1004,y+64,606);
    ctx.textAlign = "left";
  });
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done,"image/png"));
  if (!blob) throw new Error("IMAGE_FAILED");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "brawloop.png";
  try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000); }
}
