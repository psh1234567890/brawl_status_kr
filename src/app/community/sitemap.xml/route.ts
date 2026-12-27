import { communitySitemap, indexingEnabled } from "../../../server/communitySeo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const headers = {"Cache-Control":"private, no-store","Content-Type":"application/xml; charset=utf-8"};
  if (!indexingEnabled()) return new Response(null,{status:404,headers});
  try {
    // URLs consist exclusively of the site origin, supported locale and UUID.
    const urls = await communitySitemap();
    return new Response('<?xml version="1.0" encoding="UTF-8"?>'+
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
      urls.map(url=>"<url><loc>"+url+"</loc></url>").join("")+"</urlset>",{headers});
  } catch { return new Response(null,{status:503,headers}); }
}
