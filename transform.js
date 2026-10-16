// TRMNL serverless transform (Node): parses the Album of the Day page fetched by
// the polling URL into the merge variables the templates render.

function run(input) {
  const html = typeof input.data === "string" ? input.data : "";
  const article = parseFirstArticle(html);
  if (!article) throw new Error("Could not parse album of the day");
  return article;
}

function parseFirstArticle(html) {
  // Find the first list-article aotd block
  const articleStart = html.indexOf('<div class="list-article  aotd">');
  if (articleStart === -1) return null;

  // Extract a chunk around the first article (they're ~500 chars each)
  const chunk = html.substring(articleStart, articleStart + 1000);

  // Image URL: <img src="https://f4.bcbits.com/img/0043031976_2.jpg">
  const imgMatch = chunk.match(/<img\s+src="(https:\/\/f4\.bcbits\.com\/img\/[^"]+)"/);
  if (!imgMatch) return null;
  // Upgrade to higher-res version
  const image_url = imgMatch[1].replace(/_\d+\.jpg$/, "_16.jpg");

  // Article URL: <a class="title" href="/album-of-the-day/...">
  const urlMatch = chunk.match(/<a\s+class="title"\s+href="([^"]+)"/);
  const articleUrl = urlMatch
    ? "https://daily.bandcamp.com" + urlMatch[1]
    : null;

  // Title text: <a class="title" href="...">Artist, "Album Title"</a>
  const titleMatch = chunk.match(
    /<a\s+class="title"\s+href="[^"]*">([^<]+)<\/a>/,
  );
  if (!titleMatch) return null;

  const fullTitle = titleMatch[1].trim();
  let artist = fullTitle;
  let title = fullTitle;

  // Split "Artist, "Album Title"" into parts
  const commaQuote = fullTitle.indexOf(', “');
  if (commaQuote !== -1) {
    artist = fullTitle.substring(0, commaQuote);
    title = fullTitle
      .substring(commaQuote + 3)
      .replace(/[“”"]/g, "");
  } else {
    const commaRegular = fullTitle.indexOf(', "');
    if (commaRegular !== -1) {
      artist = fullTitle.substring(0, commaRegular);
      title = fullTitle.substring(commaRegular + 3).replace(/"/g, "");
    }
  }

  // Date: text after middot span in article-info-text
  const dateMatch = chunk.match(
    /class="middot">[^<]*<\/span>\s*\n?\s*([A-Z][a-z]+ \d{1,2}, \d{4})/,
  );
  // Emit a machine-readable ISO date (YYYY-MM-DD) so the template can localize
  // the display with Intl on-device rather than baking in English month names.
  const date = dateMatch ? toISODate(dateMatch[1].trim()) : null;

  return {
    title,
    artist,
    date,
    image_url,
    url: articleUrl,
    vestaboard_title: toBoardText(title),
    vestaboard_artist: toBoardText(artist),
  };
}

// Letters NFKD cannot strip to A-Z, and brackets that would read as {63}-{69} color codes.
const BOARD_CHARACTERS = {
  "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-",
  "æ": "ae", "ø": "o", "œ": "oe", "ł": "l", "đ": "d", "þ": "th",
  "[": "(", "]": ")", "{": "(", "}": ")",
};

function toBoardText(text) {
  // Vestaboard flaps cover A-Z, 0-9 and a few symbols; other characters show as blank flaps.
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/./gu, (ch) => BOARD_CHARACTERS[ch.toLowerCase()] ?? ch)
    .toUpperCase();
}

function toISODate(displayDate) {
  // Parse the source's "July 14, 2026" as a UTC calendar date.
  const ms = Date.parse(displayDate + " UTC");
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}
