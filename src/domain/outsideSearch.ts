// Links that open the same search on other job sites. Nothing is fetched from them: the person does the search there.
export function outsideSearchLinks(q: string, location: string) {
  const keywords = q.trim() || "software engineer";
  const place = location.trim() || "India";
  const slug = keywords
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const enc = encodeURIComponent;
  return {
    linkedin: `https://www.linkedin.com/jobs/search/?keywords=${enc(keywords)}&location=${enc(place)}`,
    naukri: `https://www.naukri.com/${slug}-jobs?k=${enc(keywords)}&l=${enc(place)}`,
  };
}
