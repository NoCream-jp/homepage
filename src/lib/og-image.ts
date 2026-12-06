import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTH = 1000;
const HEIGHT = 630;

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
  const titleLines = wrapTitle(title, 18);
  const titleFontSize = titleLines.length > 2 ? 34 : 40;
  const titleLineHeight = 40;
  const titleBottomY = 486;
  const titleStartY = titleBottomY - (titleLines.length - 1) * titleLineHeight;
  const iconCenterY =
    titleStartY + ((titleLines.length - 1) * titleLineHeight) / 2;
  const dateY = 552;
  const urlY = 608;

  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lowerFade" x1="0" y1="190" x2="0" y2="${HEIGHT}" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="0.25" stop-color="#ffffff" stop-opacity="0.14" />
          <stop offset="0.4" stop-color="#ffffff" stop-opacity="0.88" />
          <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.98" />
          <stop offset="1" stop-color="#ffffff" stop-opacity="0.99" />
        </linearGradient>
      </defs>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#lowerFade)" />
      <circle cx="120" cy="${iconCenterY}" r="47" fill="#ffffff" stroke="#17202a" stroke-width="2" />
      <image href="${logoDataUri}" x="76" y="${iconCenterY - 44}" width="88" height="88" preserveAspectRatio="xMidYMid meet" />
      <text x="184" y="${titleStartY}" fill="#17202a" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="${titleFontSize}" font-weight="700">
        ${titleLines
          .map(
            (line, index) =>
              `<tspan x="184" dy="${index === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`
          )
          .join("")}
      </text>
      <line x1="72" y1="524" x2="928" y2="524" stroke="#17202a" stroke-opacity="0.16" />
      <text x="928" y="${dateY}" text-anchor="end" fill="#334155" fill-opacity="0.84" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="23" font-weight="600">公開日: ${escapeXml(date)}</text>
      <text x="72" y="${urlY}" fill="#475569" fill-opacity="0.76" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="19">${escapeXml(url)}</text>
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
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "attention" })
    .png()
    .toBuffer();
  const overlay = createOverlay({
    title,
    date: formatDate(date),
    url,
    logoDataUri: `data:image/png;base64,${logoBuffer.toString("base64")}`,
  });

  return sharp(baseImage)
    .composite([{ input: overlay }])
    .png()
    .toBuffer();
}
