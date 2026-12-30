// Official YouTube Music links only. This module never fetches or plays media,
// detects subscriptions, opens apps, or triggers navigation on visibility changes.
export const YTM_PACKAGE='com.google.android.apps.youtube.music';
export const isYouTubeMusicTrack=t=>Boolean(t?.source==='youtube'&&typeof t.id==='string'&&/^[\w-]{11}$/.test(t.id));

export function youtubeMusicPosition(position,duration){
  const max=Number.isFinite(duration)&&duration>0?Math.min(duration,86400):86400;
  return Math.floor(Math.max(0,Math.min(max,Number.isFinite(position)?position:0)));
}
export function youtubeMusicUrl(t,position=0){
  if(!isYouTubeMusicTrack(t))return null;
  const u=new URL('https://music.youtube.com/watch');
  u.searchParams.set('v',t.id);
  const p=t.live?0:youtubeMusicPosition(position,Number(t.duration));
  if(p>0)u.searchParams.set('t',String(p));
  return u.href;
}
// Use only from an explicit user click on Android. If the app is unavailable,
// Android/Chrome may use the official HTTPS fallback.
export function youtubeMusicIntent(t,position=0){
  const url=youtubeMusicUrl(t,position);if(!url)return null;
  const u=new URL(url);
  return 'intent://'+u.host+u.pathname+u.search+'#Intent;scheme=https;package='+YTM_PACKAGE+
    ';S.browser_fallback_url='+encodeURIComponent(url)+';end';
}
export function youtubeMusicSearch(t){
  if(!isYouTubeMusicTrack(t)||typeof t.title!=='string'||!t.title.trim()||t.title==='YouTube 영상')return null;
  const q=[t.title.slice(0,200),typeof t.artist==='string'?t.artist.slice(0,100):''].filter(Boolean).join(' ').trim();
  const u=new URL('https://music.youtube.com/search');u.searchParams.set('q',q);return u.href;
}
