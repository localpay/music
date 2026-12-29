// Apple 팟캐스트 공개 목록 → 플레이어가 쓰는 모양 (서버와 화면이 함께 사용)
const A = 'https://itunes.apple.com';
export const podcastUrl = {
  top: () => `${A}/kr/rss/toppodcasts/limit=20/json`,
  search: (q) => `${A}/search?media=podcast&country=KR&limit=24&term=${encodeURIComponent(q)}`,
  show: (id) => `${A}/lookup?id=${id}&entity=podcastEpisode&country=KR&limit=60`,
};
export const toTopShow = (e) => ({
  id: e.id.attributes['im:id'], title: e['im:name'].label, artist: e['im:artist']?.label || '',
  art: (e['im:image']?.at(-1)?.label || '').replace(/\/\d+x\d+bb/, '/400x400bb'),
});
export const toShow = (r) => ({ id: String(r.collectionId), title: r.collectionName, artist: r.artistName || '', art: r.artworkUrl600 || r.artworkUrl100 || '' });
export const toEpisode = (r) => ({
  source: 'podcast', id: String(r.trackId), showId: String(r.collectionId||''), title: r.trackName, artist: r.collectionName,
  art: r.artworkUrl600 || r.artworkUrl160 || '', duration: Math.round((r.trackTimeMillis || 0) / 1000),
  link: r.trackViewUrl || '', stream: r.episodeUrl.replace(/^http:/, 'https:'),
  desc: String(r.description || r.shortDescription || '').replace(/<[^>]+>/g, ' ').slice(0, 1500), date: r.releaseDate || '',
});
