import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const WIDTH = 1000;
const HEIGHT = 630;

const PADDING = 80;
const CONTENT_LEFT = PADDING;
const CONTENT_RIGHT = WIDTH - PADDING;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;

const COLORS = {
  background: "#ffffff",
  primary: "#000000",
  secondary: "#999999",
  border: "#e5e5e5",
  label: "#f3f3f3",
};

const FONT_FAMILY = "'Noto Sans JP', 'Yu Gothic', Meiryo, Arial, sans-serif";

const LOGO_PATH = path.resolve(process.cwd(), "public/images/brand/logo.png");

const LOGO_SIZE = 64;

interface CreateArticleOgImageOptions {
  title: string;
  date: Date;
  url: string;
}

// XMLの特殊文字をエスケープ
function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

// 日付の整形
function formatDate(date: Date) {
  return date.toISOString().slice(0, 10).replaceAll("-", ".");
}

// URLからドメインを取得
function formatDomain(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// 文字列の描画幅を推定
function estimateTextWidth(text: string, fontSize: number) {
  return [...text].reduce((width, char) => {
    if (/\s/.test(char)) {
      return width + fontSize * 0.35;
    }

    if (/[ilI.,:;!|]/.test(char)) {
      return width + fontSize * 0.35;
    }

    if (/[MW@%]/.test(char)) {
      return width + fontSize;
    }

    if (/^[\u0000-\u00ff]$/.test(char)) {
      return width + fontSize * 0.65;
    }

    return width + fontSize;
  }, 0);
}

// タイトルを指定幅で改行
function wrapTitle(title: string, fontSize: number, maxWidth: number) {
  const lines: string[] = [];
  let line = "";

  for (const char of title) {
    if (line && estimateTextWidth(line + char, fontSize) > maxWidth) {
      lines.push(line.trim());
      line = "";
    }

    line += char;
  }

  if (line) {
    lines.push(line.trim());
  }

  return lines.length > 0 ? lines : [title];
}

// タイトルの文字サイズと行数を自動調整
function layoutTitle(title: string, maxWidth: number) {
  const fontSizes = [48, 46, 44, 42, 40, 36];

  for (const fontSize of fontSizes) {
    const lines = wrapTitle(title, fontSize, maxWidth);

    if (lines.length <= 3) {
      return { lines, fontSize };
    }
  }

  const fontSize = 32;
  const lines = wrapTitle(title, fontSize, maxWidth);

  if (lines.length > 4) {
    lines.length = 4;

    const characters = [...lines[3]];

    while (
      characters.length > 0 &&
      estimateTextWidth(characters.join("") + "…", fontSize) > maxWidth
    ) {
      characters.pop();
    }

    lines[3] = characters.join("") + "…";
  }

  return { lines, fontSize };
}

// テキスト・装飾をSVGとして生成
function createOverlay({
  title,
  date,
  url,
}: {
  title: string;
  date: string;
  url: string;
}) {
  const domain = formatDomain(url);

  const { lines, fontSize } = layoutTitle(title, CONTENT_WIDTH - 6);

  const lineHeight = Math.round(fontSize * 1.4);
  const titleStartY = 200 + fontSize;

  return Buffer.from(`
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="${WIDTH}"
      height="${HEIGHT}"
      viewBox="0 0 ${WIDTH} ${HEIGHT}"
    >

      <!-- 外枠 -->
      <rect
        x="18"
        y="18"
        width="${WIDTH - 36}"
        height="${HEIGHT - 36}"
        fill="none"
        stroke="${COLORS.border}"
        stroke-width="2"
      />

      <!-- Blogラベル -->
      <rect
        x="${CONTENT_LEFT}"
        y="107"
        width="76"
        height="40"
        rx="8"
        fill="${COLORS.label}"
      />

      <text
        x="${CONTENT_LEFT + 38}"
        y="134"
        text-anchor="middle"
        fill="${COLORS.primary}"
        font-family="${FONT_FAMILY}"
        font-size="22"
        font-weight="600"
      >Blog</text>

      <!-- 公開日 -->
      <text
        x="${CONTENT_LEFT + 96}"
        y="134"
        fill="${COLORS.secondary}"
        font-family="${FONT_FAMILY}"
        font-size="22"
        font-weight="400"
      >${escapeXml(date)}</text>

      <!-- 記事タイトル -->
<text
  x="${CONTENT_LEFT}"
  y="${titleStartY}"
  fill="${COLORS.primary}"
  font-family="${FONT_FAMILY}"
  font-size="${fontSize}"
  font-weight="500"
>${lines
    .map(
      (line, index) =>
        `<tspan
        x="${CONTENT_LEFT}"
        dy="${index === 0 ? 0 : lineHeight}"
      >${escapeXml(line)}</tspan>`
    )
    .join("")}</text>

      <!-- フッターの区切り線 -->
      <line
        x1="${CONTENT_LEFT}"
        y1="478"
        x2="${CONTENT_RIGHT}"
        y2="478"
        stroke="${COLORS.border}"
        stroke-width="1.5"
      />

      <!-- ドメイン -->
      <text
        x="${CONTENT_LEFT}"
        y="539"
        fill="${COLORS.secondary}"
        font-family="${FONT_FAMILY}"
        font-size="24"
        font-weight="500"
      >${escapeXml(domain)}</text>

    </svg>
  `);
}

// OGP画像の生成
export async function createArticleOgImage({
  title,
  date,
  url,
}: CreateArticleOgImageOptions) {
  const logoBuffer = await readFile(LOGO_PATH);

  // ロゴのアスペクト比・色・透過情報を維持
  const logoImage = await sharp(logoBuffer)
    .resize(LOGO_SIZE, LOGO_SIZE, {
      fit: "contain",
      position: "centre",
      background: {
        r: 255,
        g: 255,
        b: 255,
        alpha: 0,
      },
    })
    .png()
    .toBuffer();

  // SVGレイヤー
  const overlay = createOverlay({
    title,
    date: formatDate(date),
    url,
  });

  // ロゴの配置座標
  const logoLeft = Math.floor(CONTENT_RIGHT - LOGO_SIZE);
  const logoTop = 497;

  // 白背景の上にSVGとロゴを合成
  return sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 4,
      background: COLORS.background,
    },
  })
    .composite([
      {
        input: overlay,
        left: 0,
        top: 0,
      },
      {
        input: logoImage,
        left: logoLeft,
        top: logoTop,
      },
    ])
    .png()
    .toBuffer();
}
