import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTH = 1000;
const HEIGHT = 630;
const SAFE_AREA_SIZE = HEIGHT;
const SAFE_AREA_LEFT = (WIDTH - SAFE_AREA_SIZE) / 2;

export type ArticleImage =
  | string
  | {
      src: string;
      fsPath?: string;
    };

interface CreateArticleOgImageOptions {
  articleId: string;
  title: string;
  date: Date;
  url: string;
  image: ArticleImage;
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function wrapTitle(title: string, maxCharacters: number) {
  const characters = [...title];
  const lines: string[] = [];

  while (characters.length > 0 && lines.length < 3) {
    lines.push(characters.splice(0, maxCharacters).join(""));
  }

  if (characters.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
  }

  return lines.length > 0 ? lines : [title];
}

function toAbsolutePath(candidate: string) {
  if (candidate.startsWith("file://")) {
    return fileURLToPath(candidate);
  }

  if (/^\/(?:src|public)\//.test(candidate)) {
    return path.resolve(process.cwd(), candidate.slice(1));
  }

  return path.isAbsolute(candidate)
    ? candidate
    : path.resolve(process.cwd(), candidate);
}

function imagePathCandidates(image: ArticleImage, postId: string) {
  const source = typeof image === "string" ? image : image.src;
  const candidates: string[] = [];

  if (typeof image !== "string" && image.fsPath) {
    candidates.push(image.fsPath);
  }

  try {
    const sourceUrl = new URL(source, "https://astro.invalid");
    const href = sourceUrl.searchParams.get("href");

    if (href) {
      candidates.push(href);
    }
  } catch {
    // A relative frontmatter path is handled below.
  }

  if (source.startsWith("./") || source.startsWith("../")) {
    candidates.push(
      path.resolve(process.cwd(), "src/content/blog", postId, source)
    );
  } else if (!source.startsWith("http://") && !source.startsWith("https://")) {
    candidates.push(source);

    if (source.startsWith("/")) {
      candidates.push(path.resolve(process.cwd(), "dist", source.slice(1)));
    }
  }

  return [...new Set(candidates)].map(toAbsolutePath);
}

async function resolveImagePath(image: ArticleImage, postId: string) {
  for (const candidate of imagePathCandidates(image, postId)) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next representation of Astro's image metadata.
    }
  }

  throw new Error(
    `Unable to resolve the first OGP image for article: ${postId}`
  );
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10).replaceAll("-", "/");
}

function createOverlay({
  title,
  date,
  url,
  logoDataUri,
}: {
  title: string;
  date: string;
  url: string;
  logoDataUri: string;
}) {
  const titleLines = wrapTitle(title, 17);
  const titleFontSize = titleLines.length > 2 ? 26 : 29;
  const titleLineHeight = 32;
  const titleBottomY = 490;
  const titleStartY = titleBottomY - (titleLines.length - 1) * titleLineHeight;
  const iconSize = 58;
  const contentLeft = SAFE_AREA_LEFT + 25;
  const contentRight = SAFE_AREA_LEFT + SAFE_AREA_SIZE - 25;
  const iconCenterX = contentLeft + 35;
  const iconCenterY =
    titleStartY + ((titleLines.length - 1) * titleLineHeight) / 2;
  const titleX = contentLeft + 84;
  const dateY = 528;
  const urlY = 566;

  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="metadataFade" x1="0" y1="220" x2="0" y2="${HEIGHT}" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="0.35" stop-color="#ffffff" stop-opacity="0.72" />
          <stop offset="0.62" stop-color="#ffffff" stop-opacity="0.94" />
          <stop offset="1" stop-color="#ffffff" stop-opacity="0.98" />
        </linearGradient>
      </defs>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#metadataFade)" />
      <circle cx="${iconCenterX}" cy="${iconCenterY}" r="30" fill="#ffffff" stroke="#475569" stroke-width="1" />
      <image href="${logoDataUri}" x="${iconCenterX - iconSize / 2}" y="${iconCenterY - iconSize / 2}" width="${iconSize}" height="${iconSize}" preserveAspectRatio="xMidYMid meet" />
      <text x="${titleX}" y="${titleStartY}" fill="#334155" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="${titleFontSize}" font-weight="400">
        ${titleLines
          .map(
            (line, index) =>
              `<tspan x="${titleX}" dy="${index === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`
          )
          .join("")}
      </text>
      <text x="${contentRight}" y="${dateY}" text-anchor="end" fill="#64748b" fill-opacity="0.82" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="17" font-weight="400">公開日: ${escapeXml(date)}</text>
      <text x="${contentLeft}" y="${urlY}" fill="#94a3b8" fill-opacity="0.9" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="15" font-weight="400">${escapeXml(url)}</text>
    </svg>
  `);
}

export async function createArticleOgImage({
  articleId,
  title,
  date,
  url,
  image,
}: CreateArticleOgImageOptions) {
  const imagePath = await resolveImagePath(image, articleId);
  const [sourceBuffer, logoBuffer] = await Promise.all([
    readFile(imagePath),
    readFile(path.resolve(process.cwd(), "public/images/brand/logo.png")),
  ]);

  const baseImage = await sharp(sourceBuffer)
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .png()
    .toBuffer();
  const overlay = createOverlay({
    title,
    date: formatDate(date),
    url,
    logoDataUri: `data:image/png;base64,${Buffer.from(logoBuffer).toString("base64")}`,
  });

  return sharp(baseImage)
    .composite([{ input: overlay }])
    .png()
    .toBuffer();
}
