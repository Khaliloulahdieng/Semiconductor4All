// schema.org description of a page (JSON-LD), built only from the site's own data. Used by layouts/base.njk.
// `d`: { site, url, title, description, deviceId, specs, techName, techId, isPost, date, updated, tags, image, tag }
export function structuredData(d) {
  const abs = (path) => new URL(path, d.site.url).href;
  const url = abs(d.url), home = abs("/");
  const website = { "@type": "WebSite", "@id": home + "#website", name: d.site.title, url: home };
  const page = { url, description: d.description, inLanguage: d.site.language, isPartOf: { "@id": website["@id"] } };
  const graph = [];

  if (d.url === "/") graph.push({ ...website, description: d.site.description, inLanguage: d.site.language });
  else if (d.deviceId) graph.push(website, { "@type": "LearningResource", name: d.title, ...page, learningResourceType: "Interactive simulation", about: d.techName, keywords: d.specs });
  else if (d.isPost) {
    graph.push(website, {
      "@type": "BlogPosting", headline: d.title, ...page, mainEntityOfPage: url,
      datePublished: day(d.date), dateModified: d.updated && day(d.updated),
      author: { "@type": "Organization", name: d.site.author, url: home },
      keywords: (d.tags || []).filter((t) => t !== "posts"),
      image: d.image && abs(d.image),
    });
  }

  // the same trail as the breadcrumb shown on the page
  const trail = d.techId ? [["Technologies", "/technologies/"], [d.techName, `/technologies/${d.techId}/`]]
    : d.isPost || d.tag ? [["Articles", "/blog/"]] : [];
  if (d.deviceId || d.isPost) trail.push([d.title, d.url]);
  if (d.tag) trail.push(["#" + d.tag, d.url]);
  if (trail.length) {
    graph.push({ "@type": "BreadcrumbList", itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })) });
  }
  return graph.length ? { "@context": "https://schema.org", "@graph": graph } : null;
}
const day = (v) => new Date(v).toISOString().slice(0, 10);

// Safe inside <script>: no "<" means no "</script>" and no "<!--".
export const jsonForScript = (value) =>
  JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
