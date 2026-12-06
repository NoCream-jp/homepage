import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCollection, type CollectionEntry } from "astro:content";
import type { APIRoute } from "astro";
import { createArticleOgImage, type ArticleImage } from "../../lib/og-image";

interface Props {
  post: CollectionEntry<"blog">;
}

const fallbackPath = path.resolve(process.cwd(), "public/images/brand/OGP.png");

export async function getStaticPaths() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);

  return posts.map((post) => ({
    params: { id: post.id },
    props: { post },
  }));
}

export const GET: APIRoute = async ({ props, site, url }) => {
  const { post } = props as Props;
  const firstImage = post.data.images?.[0] as ArticleImage | undefined;

  if (!firstImage) {
    return new Response(await readFile(fallbackPath), {
      headers: { "Content-Type": "image/png" },
    });
  }

  const articleUrl = new URL(`/blog/${post.id}/`, site ?? url).href;
  const image = await createArticleOgImage({
    articleId: post.id,
    title: post.data.title,
    date: post.data.date,
    url: articleUrl,
    image: firstImage,
  });

  return new Response(image, {
    headers: {
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": "image/png",
    },
  });
};
