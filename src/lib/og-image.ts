import { access, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const WIDTH = 1000;
const HEIGHT = 630;
const SAFE_AREA_SIZE = HEIGHT;
const SAFE_AREA_LEFT = (WIDTH - SAFE_AREA_SIZE) / 2;

interface CreateArticleOgImageOptions {
  title: string;
  date: Date;
  url: string;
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

async function resolveTemplatePath() {
  const candidates = [
    path.resolve(process.cwd(), "public/images/brand/og-template.svg"),
  ];

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the existing site OGP until the custom template is added.
    }
  }

  throw new Error("Unable to resolve the OGP template image");
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10).replaceAll("-", ".");
}

function formatDomain(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function createOverlay({
  title,
  date,
  url,
}: {
  title: string;
  date: string;
  url: string;
}) {
  const titleFontSize = 50;
  const contentLeft = SAFE_AREA_LEFT + 25;
  const contentRight = SAFE_AREA_LEFT + SAFE_AREA_SIZE - 25;
  const titleMaxWidth = contentRight - contentLeft;
  const estimatedTitleWidth = [...title].reduce(
    (width, character) =>
      width + titleFontSize * (/^[\u0000-\u00ff]$/.test(character) ? 0.55 : 1),
    0
  );
  const titleFitAttributes =
    estimatedTitleWidth > titleMaxWidth
      ? ` textLength="${titleMaxWidth}" lengthAdjust="spacingAndGlyphs"`
      : "";
  const titleY = 275;
  const dateY = 145;
  const urlY = 335;
  const domain = formatDomain(url);

  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <text x="${contentLeft}" y="${titleY}" fill="#ffffff" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="${titleFontSize}" font-weight="400"${titleFitAttributes}>${escapeXml(title)}</text>
      <text x="${contentLeft}" y="190" fill="#ffffff" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="22" font-weight="400">blog</text>
      <text x="${contentLeft}" y="${dateY}" fill="#ffffff" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="22" font-weight="400">${escapeXml(date)}</text>
      <text x="${contentLeft}" y="${urlY}" fill="#ffffff" font-family="Arial, 'Yu Gothic', 'Noto Sans JP', sans-serif" font-size="17" font-weight="400">${escapeXml(domain)}</text>
    </svg>
  `);
}

export async function createArticleOgImage({
  title,
  date,
  url,
}: CreateArticleOgImageOptions) {
  const templatePath = await resolveTemplatePath();
  const templateBuffer = await readFile(templatePath);

  const baseImage = await sharp(templateBuffer)
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .png()
    .toBuffer();
  const overlay = createOverlay({
    title,
    date: formatDate(date),
    url,
  });

  return sharp(baseImage)
    .composite([{ input: overlay }])
    .png()
    .toBuffer();
}
