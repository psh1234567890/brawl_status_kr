import {randomUUID} from "node:crypto";
import {Pool} from "pg";
import {test,expect} from "./fixtures/auth";
import {locales,localizedHref,hreflangByLocale} from "../src/i18n/config";

const url = process.env.DATABASE_URL;
const enabled = process.env.COMMUNITY_PUBLIC_INDEXING === "1";
const origin = "https://www.brawl-o1.site";
const xml = "/community/sitemap.xml";
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
if (url && (!["localhost","127.0.0.1","[::1]"].includes(new URL(url).hostname) || !new URL(url).pathname.endsWith("_test"))) {
  throw new Error("Disposable database required");
}

test("board translations, private editor and both index modes",async ({request,page})=>{
  test.setTimeout(60000);
  const links = new Map(locales.map(locale=>[hreflangByLocale[locale],origin+localizedHref(locale,"/community")]));
  for(const path of links.values()) {
    const html = await (await request.get(new URL(path).pathname)).text();
    const info = await page.evaluate(source=>{
      const doc = new DOMParser().parseFromString(source,"text/html");
      return {canonical:doc.querySelector('link[rel="canonical"]')?.getAttribute("href"),
        alternates:Array.from(doc.querySelectorAll('link[hreflang]'),link=>[link.getAttribute("hreflang"),link.getAttribute("href")])};
    },html);
    expect(info.canonical).toBe(path);
    expect(Object.fromEntries(info.alternates)).toEqual(Object.fromEntries(links));
  }
  for(const path of ["/community/new","/en/community/new"]){
    const html = await (await request.get(path)).text();
    expect(html).toMatch(/name="robots" content="noindex/);
    expect(html).not.toContain('rel="canonical"');
  }
  expect((await request.get(xml)).status()).toBe(enabled ? 200 : 404);
});

test("only the reviewed original can be indexed and revocation removes its preview and sitemap link",async ({
  request,syntheticAccount,context,
})=>{
  const db = new Pool({connectionString:url,max:1});
  const id = randomUUID(), owner = syntheticAccount.userId;
  const path = "/en/community/"+id;
  const title = "Test article about map control";
  const body = "Holding the central lane allows both teammates to recover before the next round.";
  const html = async (route=path) => {
    const response = await request.get(route,{headers:{"user-agent":"Twitterbot/1.0"}});
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    return response.text();
  };
  async function absent() {
    const source = await html();
    expect(source).toMatch(/name="robots" content="noindex/);
    expect(source).not.toContain('rel="canonical"');
    expect(source).not.toContain(title);
    expect(source).not.toContain(body);
    expect(await (await request.get(xml)).text()).not.toContain(id);
  }
  try {
    await db.query("INSERT INTO community_profiles(user_id,alias,rules_version) VALUES ($1,'Loop-AAAABBBBCCCC','test')",[owner]);
    await db.query("INSERT INTO community_posts(id,author_id,locale,status,title,body,evidence_urls) VALUES ($1,$2,'en','published',$3,$4,'[]')",[id,owner,title,body]);
    await absent();
    await db.query("UPDATE community_posts SET reviewed_at=now() WHERE id=$1",[id]);
    if (!enabled) {await absent();return;}
    const source = await html();
    expect(source).toContain('<link rel="canonical" href="'+origin+path+'"');
    expect(source).toContain('property="og:url" content="'+origin+path+'"');
    expect(source).toContain('property="og:title" content="'+title+' | Brawloop"');
    expect(source).toContain('property="og:description" content="'+body+'"');
    expect(source).toContain('property="og:image" content="'+origin+'/favicon.png"');
    expect(source).toContain('name="robots" content="index, nofollow');
    expect(source).toContain("<h2>"+title+"</h2>");
    for(const secret of [owner,syntheticAccount.email,syntheticAccount.googleSubject,"Loop-AAAABBBBCCCC"]) expect(source).not.toContain(secret);
    const translated = await html("/community/"+id);
    expect(translated).toContain('rel="canonical" href="'+origin+path+'"');
    expect(translated).toContain('name="robots" content="noindex');
    expect(translated).not.toContain('hrefLang="ko-KR"');
    expect(await (await context.request.get(path)).text()).not.toContain(title);
    expect(await (await request.get(xml)).text()).toContain("<loc>"+origin+path+"</loc>");
    await db.query("UPDATE community_posts SET report_flags=1 WHERE id=$1",[id]);
    await absent();
    for (const suffix of ["https://spam.invalid", "test@example.invalid", "#QQQQ999", "010-0000-0000"]) {
      await db.query("UPDATE community_posts SET report_flags=0,body=$2 WHERE id=$1",[id,body+" "+suffix]);
      await absent();
    }
    // A public edit awaiting fresh review must also remove the old preview.
    await db.query("UPDATE community_posts SET reviewed_at=NULL,body=$2 WHERE id=$1",[id,body]);
    await absent();
    for(const status of ["hidden","rejected","pending","withdrawn"]){
      await db.query("UPDATE community_posts SET status=$2,body=$3,reviewed_at=now() WHERE id=$1",[id,status,body]);
      await absent();
    }
  } finally { await db.end(); }
});
