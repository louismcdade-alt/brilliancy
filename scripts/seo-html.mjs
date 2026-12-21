// The HTML response, React and structured data use the same FAQ source.
const escapeHtml = (value) => value.replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);

export function renderSeo(html, faq) {
  const url = "https://brilliancychess.com/";
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": url + "#website", name: "Brilliancy", alternateName: "Brilliancy Chess", url },
      { "@type": "WebApplication", "@id": url + "#app", name: "Brilliancy", url,
        applicationCategory: "GameApplication", applicationSubCategory: "Chess analysis",
        operatingSystem: "Any", browserRequirements: "Requires JavaScript and WebAssembly",
        inLanguage: "en", image: url + "og.png",
        description: "Free brilliant move finder for chess.com and Lichess. Stockfish analyses public games locally in your browser.",
        offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" }, isAccessibleForFree: true },
      { "@type": "FAQPage", "@id": url + "#faq", mainEntity: faq.map(({ question, answer }) => ({
        "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer },
      })) },
    ],
  };
  const body = '<section class="faq wrap" aria-label="About Brilliancy">' + faq.map(({ id, question, answer }) =>
    '<section aria-labelledby="' + escapeHtml(id) + '"><h2 id="' + escapeHtml(id) + '">' + escapeHtml(question) + '</h2><p>' + escapeHtml(answer) + '</p></section>'
  ).join('') + '</section>';
  for (const marker of ['<!-- seo:faq -->', '<!-- seo:structured-data -->']) {
    if (!html.includes(marker)) throw new Error('Missing SEO template marker: ' + marker);
  }
  return html.replace('<!-- seo:faq -->', body).replace('<!-- seo:structured-data -->',
    '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, '\\u003c') + '</script>');
}
