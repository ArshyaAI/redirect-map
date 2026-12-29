# redirect-map

Your new site is on staging. You know which URLs will disappear, but you still need to find the right page for each one. This tool compares the titles in two crawl exports and drafts a 301 redirect map for a relaunch on the **same public domain**.

With Node.js 22.23.2 or newer, run the included example from the project folder:

```sh
node redirect-map.mjs fixtures/old.csv fixtures/new.csv
```

No install or network access. The example produces **7 redirects, 1 unchanged page and 17 rows to review**. For your own run, replace the two filenames and add a fresh output directory as the third argument. The default is `redirects`. Existing directories are never overwritten.

## Use it as a coding agent skill

Copy `SKILL.md`, `redirect-map.mjs` and `csv.mjs` together into one of these folders at the root of your website project:

* [Claude Code](https://code.claude.com/docs/en/skills): `.claude/skills/redirect-map/`
* [Codex](https://developers.openai.com/codex/skills/): `.agents/skills/redirect-map/`

Start a new session in that project and ask: “Use redirect-map to plan 301 redirects for my website relaunch. Show me the unresolved URLs.”

## What happens to a page

One row from the old crawl:

```csv
Address,Status Code,Title 1
https://studio.example/visit/fees.html,200,"Tickets, passes and workshops"
```

The same title appears once on staging:

```csv
URL,Title,Status
https://preview.example/tickets,"Tickets, passes and workshops",200
```

In `redirects/redirect-map.csv`:

```csv
old_url,title,action,target_path,reason,candidate_urls
https://studio.example/visit/fees.html,"Tickets, passes and workshops",redirect,/tickets,unique title,"[""https://preview.example/tickets""]"
```

The rule points to `/tickets`, never to the staging host. The old `/press` page has two matches, so both URLs appear in `candidate_urls` and the target stays blank. The CSV keeps one row per old page in input order. `keep` means the path and title stayed the same. `review` gives the first reason a rule was skipped.

## Using your exports

Export complete UTF-8 CSVs, one origin per file, with a header. Commas, semicolons and tabs work. Use `URL` or `Address` for absolute HTTP(S) URLs and `Title`, `Title 1` or `Page Title` for titles. A `Status Code`, `HTTP Status Code` or `Status` column is optional. If present, only `200` or `200 OK` qualifies. Without it, the tool assumes the pages are live. Keep private URLs out of shared files.

Check every proposed target before deploying. On a test copy, use **one** of these snippets before your existing rewrites:

* `apache.txt` goes in the document root's `.htaccess` with Apache 2.4 and `mod_rewrite` enabled.
* `nginx.conf` goes inside the public site's `server` block.

Rules match exact paths. A trailing slash matters. Requests with query parameters fall through to your existing configuration. We ran the generated rules on Apache and nginx in a shop migration test. Each redirect reached its target in one hop. Check the same on your site. The tool never checks the server.

## What it misses

Titles must match exactly after normalizing whitespace and Unicode. A reused title can still point to the wrong content. Duplicate or one-word titles, changed path numbers, possible language changes and occupied paths need review. The tool also skips the root, query strings, fragments and paths outside plain ASCII letters, digits and `._~/-`. It stops above 500,000 candidate pairs.

| Synthetic relaunch | Known moves | Correct rules | Wrong rules | Moves left open |
|---|---:|---:|---:|---:|
| Canoe rentals | 228 | 72 | 0 | 156 |
| Museum | 135 | 18 | 0 | 117 |
| Print studio | 13 | 7 | 0 | 6 |

These are test cases, not customer results. The first two used full crawler-style exports with status codes. Only the studio fixture ships here. Its 17 review rows include six real moves and eleven cases with no approved redirect. Run `node --test test.mjs` to check the example and edge cases.

## When titles are not enough

[Altpfad](https://altpfad-production.up.railway.app/?ref=github) compares page content and flags missing pages. Preview ten matches free. The full plan costs CHF 79 once per relaunch.

For a remote comparison, connect an MCP client to `https://altpfad-production.up.railway.app/mcp` using Streamable HTTP. Unlike the local CLI, `start_comparison` sends the two public sites to Context.dev. Use it only with permission to process both sites. `get_comparison` returns the preview and a private browser link. Keep that link private. Only the browser can unlock the full plan.
