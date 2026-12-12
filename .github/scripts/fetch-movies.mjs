import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.TMDB_READ_TOKEN;
if (!token) {
  throw new Error('Set TMDB_READ_TOKEN as a GitHub Actions secret before running this build.');
}

const apiBase = 'https://api.themoviedb.org/3';
const pageLimit = Math.min(Math.max(Number(process.env.TMDB_MAX_PAGES || 500), 1), 500);
const detailLimit = Math.min(Math.max(Number(process.env.TMDB_DETAIL_LIMIT || 500), 0), 1000);
const requestDelayMs = 260;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function tmdb(pathname, params = {}) {
  const url = new URL(`${apiBase}${pathname}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, accept: 'application/json' }
    });

    if (response.ok) return response.json();
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * (attempt + 1));
      continue;
    }

    const message = await response.text();
    throw new Error(`TMDB request failed (${response.status}) at ${pathname}: ${message.slice(0, 240)}`);
  }

  throw new Error(`TMDB request kept getting rate limited or unavailable at ${pathname}`);
}

const genresResponse = await tmdb('/genre/movie/list', { language: 'en-US' });
const genreNames = new Map((genresResponse.genres || []).map(genre => [genre.id, genre.name]));
const firstPage = await tmdb('/discover/movie', {
  include_adult: false,
  include_video: false,
  language: 'en-US',
  page: 1,
  sort_by: 'popularity.desc'
});

const totalPages = Math.min(Number(firstPage.total_pages || 1), pageLimit, 500);
const discovered = [...(firstPage.results || [])];

for (let page = 2; page <= totalPages; page++) {
  await sleep(requestDelayMs);
  const result = await tmdb('/discover/movie', {
    include_adult: false,
    include_video: false,
    language: 'en-US',
    page,
    sort_by: 'popularity.desc'
  });
  discovered.push(...(result.results || []));
  if (page % 50 === 0 || page === totalPages) {
    console.log(`Collected page ${page}/${totalPages} (${discovered.length} titles)`);
  }
}

const unique = [...new Map(discovered.map(movie => [movie.id, movie])).values()];
const detailIds = new Set(unique.slice(0, detailLimit).map(movie => movie.id));
const paletteSet = [
  { bg: '#101820', accent: '#38bdf8', secondary: '#a3e635' },
  { bg: '#18100c', accent: '#f97316', secondary: '#38bdf8' },
  { bg: '#0c1410', accent: '#10b981', secondary: '#a3e635' },
  { bg: '#140c0e', accent: '#f43f5e', secondary: '#e4e4e7' },
  { bg: '#0f1115', accent: '#94a3b8', secondary: '#e2e8f0' },
  { bg: '#140e1a', accent: '#c084fc', secondary: '#fb7185' }
];

function mapMovie(movie, rank) {
  const year = Number(movie.release_date?.slice(0, 4)) || null;
  const palette = paletteSet[movie.id % paletteSet.length];
  return {
    id: movie.id,
    tmdbId: movie.id,
    rank,
    title: movie.title || movie.original_title || 'Untitled',
    year,
    director: '',
    runtime: null,
    rating: Number(movie.vote_average || 0),
    voteCount: Number(movie.vote_count || 0),
    tags: (movie.genre_ids || []).map(id => genreNames.get(id)).filter(Boolean),
    studio: '',
    palette,
    aspectCode: '',
    synopsis: movie.overview || 'No synopsis is available yet.',
    cast: [],
    streaming: [],
    imdbId: null,
    posterUrl: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
    trailerQuery: `${movie.title || movie.original_title || ''} ${year || ''} official trailer`.trim(),
    tmdbUrl: `https://www.themoviedb.org/movie/${movie.id}`
  };
}

const movies = unique.map((movie, index) => mapMovie(movie, index + 1));
let detailCount = 0;
for (const movie of movies) {
  if (!detailIds.has(movie.tmdbId)) continue;
  await sleep(requestDelayMs);
  try {
    const details = await tmdb(`/movie/${movie.tmdbId}`, {
      append_to_response: 'credits,watch/providers',
      language: 'en-US'
    });
    const director = details.credits?.crew?.find(person => person.job === 'Director')?.name || '';
    const countryProviders = details['watch/providers']?.results?.US;
    movie.director = director;
    movie.runtime = Number(details.runtime) || null;
    movie.studio = details.production_companies?.[0]?.name || '';
    movie.synopsis = details.overview || movie.synopsis;
    movie.cast = (details.credits?.cast || []).slice(0, 6).map(person => person.name).filter(Boolean);
    movie.streaming = (countryProviders?.flatrate || []).map(provider => provider.provider_name).filter(Boolean);
    movie.imdbId = details.imdb_id || null;
    detailCount++;
  } catch (error) {
    console.warn(`Could not hydrate TMDB:${movie.tmdbId}: ${error.message}`);
  }
}

const outPath = path.resolve('data/movies.json');
await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, JSON.stringify({
  source: 'TMDB',
  updatedAt: new Date().toISOString(),
  totalResults: movies.length,
  detailedResults: detailCount,
  movies
}, null, 2));

console.log(`Wrote ${movies.length} movies (${detailCount} with full details) to ${outPath}`);
