import _ from 'lodash';
import got from 'got';

const BRAVE_API_KEY = process.env.CHURCHYBOT_BRAVE_API_KEY;

const URL = 'https://api.search.brave.com/res/v1/images/search';

export const IMAGE_SEARCH_ENABLED = Boolean(BRAVE_API_KEY);

const isGif = imageUrl => {
  try {
    return /\.gif$/i.test(new globalThis.URL(imageUrl).pathname);
  } catch (error) {
    return false;
  }
};

// Brave image search. Returns up to `num` randomly picked image URLs for the search text.
export const searchImages = async (text, { num = 1, animated = false } = {}) => {
  if (!BRAVE_API_KEY) {
    throw new Error('Image search is not configured (CHURCHYBOT_BRAVE_API_KEY is not set)');
  }

  let body;
  try {
    // the API has no pagination or animated filter: ask for a big batch and pick from it
    body = await got(URL, {
      searchParams: {
        q: animated ? `${text} gif` : text,
        count: animated ? 200 : 50,
        safesearch: 'strict',
      },
      headers: {
        'X-Subscription-Token': BRAVE_API_KEY,
        Accept: 'application/json',
      },
    }).json();
  } catch (error) {
    // surface Brave's own error message (rate limit, plan missing image search, ...) if there is one
    let detail;
    try {
      const parsed = JSON.parse(error.response?.body);
      detail = parsed?.error?.detail || parsed?.error?.code;
    } catch (parseError) {
      // not JSON, fall through to the generic message
    }
    throw new Error(`Image search failed: ${detail || error.message}`);
  }

  let urls = _.uniq(_.compact(_.map(body?.results, result => result?.properties?.url)));
  urls = _.filter(urls, imageUrl => /^https?:\/\//i.test(imageUrl));
  if (animated) {
    urls = _.filter(urls, isGif);
  }

  return _.sampleSize(urls, num);
};
