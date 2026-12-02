import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const base = new URL((process.env.PAGES_BASE_URL || 'https://liu-524.github.io/chatgpt-daily-digests').replace(/\/+$/, '') + '/');
const signupUrl = 'https://follow.it/multimodal-research-digest?leanpub';
const title = 'Bohan’s Research Digest';
const description = 'A daily brief on agent alignment, distributed agent coordination, and automated protein design.';
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => escapes[char]);
const xmlEscape = (value) => escape(value).replace(/&#39;/g, '&apos;');
const utcDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const prettyDate = (ymd) => utcDate.format(new Date(ymd + 'T12:00:00Z'));
const issuePath = (date) => '/issues/' + date + '/';
const issueUrl = (date) => new URL('issues/' + date + '/', base).href;
const feedUrl = new URL('rss.xml', base).href;
const assetUrl = new URL('assets/style.css', base).href;

function renderArticle(issue) {
  const papers = issue.items.map((item) => `
    <section class="paper">
      <span class="topic">${escape(item.topic)}</span>
      <h3>${escape(item.title)}</h3>
      <p>${escape(item.finding)}</p>
      <p class="relevance"><strong>Why it matters</strong> · ${escape(item.relevance)}</p>
      <p class="source"><a href="${escape(item.url)}">${escape(item.source)}</a> ·
        <time datetime="${escape(item.source_date)}">${prettyDate(item.source_date)}</time>
      </p>
    </section>`).join('');
  return `<article aria-labelledby="issue-title">
    <header class="issue-head">
      <time class="date" datetime="${escape(issue.date)}">${prettyDate(issue.date)}</time>
      <h2 id="issue-title">${escape(issue.title)}</h2>
      <p>${escape(issue.summary)}</p>
    </header>
    ${papers}
  </article>`;
}

function renderPage(issue, archive, pathname) {
  const canonical = pathname.startsWith('/issues/') ? issueUrl(issue.date) : base.href;
  const documentTitle = pathname.startsWith('/issues/') ? issue.title + ' | ' + title : title;
  const history = archive.map(({date}) =>
    `<li><a href="${escape(issueUrl(date))}">${prettyDate(date)}</a></li>`
  ).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${escape(canonical)}">
  <link rel="alternate" type="application/rss+xml" title="${escape(title)}" href="${escape(feedUrl)}">
  <link rel="stylesheet" href="${escape(assetUrl)}">
  <title>${escape(documentTitle)}</title>
</head>
<body>
  <header class="masthead">
    <div class="wrap topbar">
      <a class="wordmark" href="${escape(base.href)}">Research Digest</a>
      <nav aria-label="Primary"><a href="${escape(base.href)}">Latest</a><a href="#archive">Archive</a><a href="#subscribe">Subscribe</a></nav>
    </div>
    <div class="wrap intro"><h1>${escape(title)}</h1><p>${escape(description)}</p></div>
  </header>
  <main class="wrap grid">
    ${renderArticle(issue)}
    <aside aria-label="Subscriptions and past issues">
      <section class="box" id="subscribe">
        <h2>Subscribe</h2>
        <p>Get new issues by email or in your RSS reader.</p>
        <p><a class="button" href="${escape(signupUrl)}">Subscribe by email</a></p>
        <a href="${escape(feedUrl)}">RSS feed</a>
      </section>
      <section class="box" id="archive"><h2>Archive</h2><ul class="archive">${history}</ul></section>
    </aside>
  </main>
  <footer><div class="wrap">Curated for <a href="https://bohanliu.com/">Bohan Liu</a>. AI-assisted summaries with links to the original research.</div></footer>
</body>
</html>`;
}

function renderFeed(archive) {
  const items = archive.slice(0, 30).map((issue) => `
  <item>
    <title>${xmlEscape(issue.title)}</title>
    <link>${xmlEscape(issueUrl(issue.date))}</link>
    <guid isPermaLink="true">${xmlEscape(issueUrl(issue.date))}</guid>
    <pubDate>${new Date(issue.date + 'T13:00:00Z').toUTCString()}</pubDate>
    <description>${xmlEscape(renderArticle(issue))}</description>
  </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:atom="http://www.w3.org/2005/Atom" version="2.0"><channel>
  <title>${xmlEscape(title)}</title><link>${xmlEscape(base.href)}</link>
  <description>${xmlEscape(description)}</description><language>en</language>
  <atom:link href="${xmlEscape(feedUrl)}" rel="self" type="application/rss+xml"/>
  ${items}
</channel></rss>`;
}

function requireDate(value) {
  const ms = Date.parse(value + 'T12:00:00Z');
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new Error('Date must use YYYY-MM-DD.');
  }
  return value;
}

function requireText(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new Error('A text field is missing or exceeds its limit.');
  }
  return value.trim();
}

function cleanIssue(issue) {
  if (!issue || !Array.isArray(issue.items) || issue.items.length > 3) {
    throw new Error('Provide up to three research items.');
  }
  return {
    date: requireDate(issue.date), title: requireText(issue.title, 180), summary: requireText(issue.summary, 550),
    items: issue.items.map((item) => {
      const url = new URL(requireText(item.url, 600));
      if (url.protocol !== 'https:' || url.username || url.password) {
        throw new Error('Source links must use HTTPS.');
      }
      return {
        topic: requireText(item.topic, 80), title: requireText(item.title, 180),
        source: requireText(item.source, 180), source_date: requireDate(item.source_date),
        url: url.href, finding: requireText(item.finding, 550), relevance: requireText(item.relevance, 550),
      };
    }),
  };
}

const raw = JSON.parse(await readFile('digests.json', 'utf8'));
if (!Array.isArray(raw) || raw.length === 0) throw new Error('The archive needs at least one issue.');
const archive = raw.map(cleanIssue).sort((a, b) => b.date.localeCompare(a.date));
if (new Set(archive.map(({date}) => date)).size !== archive.length) throw new Error('Issue dates must be unique.');

await mkdir('dist/assets', {recursive: true});
await copyFile('assets/style.css', 'dist/assets/style.css');
await writeFile('dist/index.html', renderPage(archive[0], archive, '/'));
await writeFile('dist/rss.xml', renderFeed(archive));
await writeFile('dist/.nojekyll', '');
for (const issue of archive) {
  const directory = 'dist' + issuePath(issue.date);
  await mkdir(directory, {recursive: true});
  await writeFile(directory + 'index.html', renderPage(issue, archive, issuePath(issue.date)));
}
console.log(`Built ${archive.length} issues and the RSS feed at ${base.href}.`);
