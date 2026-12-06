import { getCollection, type CollectionEntry } from "astro:content";
import type { APIRoute } from "astro";
import { createArticleOgImage } from "../../lib/og-image";

interface Props {
  post: CollectionEntry<"blog">;
}

export async function getStaticPaths() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);

  return posts.map((post) => ({
    params: { id: post.id },
    props: { post },
  }));
}

export const GET: APIRoute = async ({ props, site, url }) => {
  const { post } = props as Props;
  const articleUrl = new URL(`/blog/${post.id}/`, site ?? url).href;
  const image = await createArticleOgImage({
    title: post.data.title,
    date: post.data.date,
    url: articleUrl,
  });

  return new Response(image, {
    headers: {
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": "image/png",
    },
  });
};
