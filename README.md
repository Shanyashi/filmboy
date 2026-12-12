# filmboy
# KERRO // FILM

Static movie discovery directory. GitHub Actions builds `data/movies.json` from TMDB and publishes the site to GitHub Pages.

## Enable the TMDB sync

1. Rotate the TMDB API key and Read Access Token that were shown in the screenshot. Do not commit either credential or place it in `index.html`.
2. In this repository, open **Settings → Secrets and variables → Actions → New repository secret**. Name the secret `TMDB_READ_TOKEN` and paste the newly rotated Read Access Token there.
3. Open **Settings → Pages** and select **GitHub Actions** as the build and deployment source.
4. Open **Actions → Build and publish movie directory → Run workflow**.

The workflow also runs when `main` changes and weekly. It collects up to 500 TMDB Discover pages (up to about 10,000 titles), filters out adult titles and video entries, and hydrates the first 500 results with credits and US streaming providers. The rest still include title, year, genres, rating, synopsis, and poster path. The browser reads the generated static JSON; it never receives the API token. If the secret has not been added yet, the workflow still publishes the starter catalog so the site remains available.

If the data file is missing, `index.html` falls back to its small starter catalog.

## TMDB attribution

The site includes the TMDB logo and required notice in the footer. TMDB's developer API is free for non-commercial use with attribution. Contact TMDB about a license before using its data for a commercial project: https://developer.themoviedb.org/docs/faq
