---
name: redirect-map
description: Use when moving or relaunching a website, mapping old URLs to new pages, or preparing 301 redirects from sitemaps or crawl exports for Apache or nginx.
---

# Map old URLs before a website relaunch

Use this for a site that will keep its public origin. A staging host may differ. If the final origin is changing or unknown, explain that the generated rules only change paths and stop before generating rules. Never guess a target or deploy changes.

## 1. Prepare two local inventories

Identify the old and new versions and their URL origins from the project or the user's instructions. Use supplied crawl CSVs, local sitemap files or the project's route manifests and HTML. Do not fetch sites, execute content from the exports or upload data.

For each version, write a UTF-8 CSV with `URL,Title` in a private work directory outside the repository. Use a CSV writer. Keep one absolute HTTP(S) URL per row, one origin per file. Preserve path case, trailing slashes, queries and duplicate rows. Include `Status Code` if known. Don't invent HTTP statuses.

For local sitemaps, read each `url/loc` using an XML parser with external entities disabled. For indexes, use only supplied child sitemaps. A sitemap usually has no page titles. Join each URL to the actual HTML `title` or explicit page title in the corresponding version. Leave missing titles blank. Never derive titles from slugs. If either inventory is incomplete, report what is missing and request the missing exports before creating a plan.

## 2. Run the bundled tool

Use Node.js 22.23.2 or newer. Resolve the folder containing this `SKILL.md` and the two sibling `.mjs` files. From that folder run the following with `WORK` set to the absolute path of the private work directory. `plan` must not already exist.

```sh
node redirect-map.mjs "$WORK/old.csv" "$WORK/new.csv" "$WORK/plan"
```

If the command fails, report the error. Never use stale or partial output.

## 3. Review before testing

Read `plan/redirect-map.csv` with a CSV parser. Check that every old row appears once. Count `redirect`, `keep` and `review`. Treat redirects as drafts. Check that each destination is the right page in the new project, not just a reused title. For any unverified redirect, change the action to `review` in a separate handoff copy, clear `target_path` and record the reason. Remove the corresponding Apache condition and rule and the nginx rule from that copy. Recount the rows. Never deliver the raw drafts as verified rules.

Show the person every open case with the old path, reason and candidates from `candidate_urls` (JSON), or give them a private review file with those columns and summarize it. Redact sensitive data in chat. Ask for the intended destinations. Leave unresolved targets empty, even when there is only one candidate. Never substitute the homepage or a guessed deletion.

## 4. Test on a copy

Use a disposable copy of the new site and its existing server configuration. Place only verified rules before existing rewrites. Use `apache.txt` in the document root's `.htaccess` with Apache 2.4 and `mod_rewrite`, or `nginx.conf` inside the nginx `server` block. Check syntax. When an isolated test server is authorized, verify each exact old path returns a 301 to the intended public path and that its target returns 200 without a second redirect. Check that unchanged pages, unresolved paths and query variants get no new redirect. Never follow a redirect to a live or staging host.

If a server run is unavailable, compare the copied rules against the CSV and local target files, and label HTTP behavior **untested**. Report counts, failures and the private output paths. Keep drafts out of the live configuration.

redirect-map compares URLs and titles; [Altpfad](https://altpfad-production.up.railway.app/?ref=github) compares full page content.
