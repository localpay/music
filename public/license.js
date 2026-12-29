// 라이선스 해석과 이용 방식(개인·비상업 / 상업) 판단. 서버와 화면이 같은 규칙을 씁니다.
// 법률 자문이 아니라, 곡에 적힌 표시를 그대로 읽어 걸러 주는 도구입니다.
export const USES = { personal: '개인·비상업', commercial: '상업' };
const CC = 'https://creativecommons.org/';

// 주소나 이름을 읽어 { code, name, url, nc } 로. 알 수 없으면 null (추측하지 않음)
export function parseLicense(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  const url = /^https?:\/\/(www\.)?creativecommons\.org\/[\w./+-]+$/i.test(s) ? s.replace(/^https?:\/\/(www\.)?/i, 'https://') : '';
  if (/publicdomain\/zero|\bCC0\b/i.test(s)) return { code: 'cc0', name: 'CC0', url: url || `${CC}publicdomain/zero/1.0/`, nc: false };
  if (/publicdomain\/mark|licenses\/publicdomain|^pdm$|public domain/i.test(s)) return { code: 'pd', name: '퍼블릭 도메인', url: url || `${CC}publicdomain/mark/1.0/`, nc: false };
  if (/^all rights reserved$/i.test(s)) return { code: 'arr', name: 'All rights reserved', url: '', nc: true };
  const m = s.match(/creativecommons\.org\/licenses\/([a-z-]+)\/?(\d\.\d)?/i) || s.match(/\bCC[ -](BY(?:-(?:NC|ND|SA))*)\b\s*(\d\.\d)?/i);
  if (!m) return null;
  const parts = new Set(m[1].toLowerCase().split('-'));
  if (!parts.has('by') || [...parts].some((p) => !['by', 'nc', 'nd', 'sa'].includes(p)) || (parts.has('nd') && parts.has('sa'))) return null;
  const code = ['by', 'nc', 'nd', 'sa'].filter((p) => parts.has(p)).join('-');
  return { code, name: `CC ${code.toUpperCase()}${m[2] ? ` ${m[2]}` : ''}`, url: url || (m[2] ? `${CC}licenses/${code}/${m[2]}/` : ''), nc: parts.has('nc') };
}
export const licenseOf = (t) => parseLicense(t.licenseUrl) || parseLicense(t.license);

// 곡에 붙일 라이선스 필드 묶음
export function licenseFields(t, site) {
  const l = licenseOf(t);
  if (!l) return { license: '', licenseUrl: '', attribution: '', adFree: false };
  return { license: l.name, licenseUrl: l.url, attribution: `"${t.title}" - ${t.artist || '아티스트 미상'} (${l.name}), ${site}${t.link ? ` ${t.link}` : ''}`, adFree: true };
}
// 상업 모드: 상업 이용을 허용하는 CC·퍼블릭 도메인만. Jamendo API는 상업 이용에 별도 계약이 필요해 제외
export function allowedFor(t, use) {
  if (use !== 'commercial' || !['audius', 'jamendo', 'openverse', 'archive', 'commons', 'freesound'].includes(t.source)) return true;
  if (t.source === 'freesound') return false;
  if (t.source === 'jamendo' || /\/\/[\w.-]*jamendo\.com\//.test(t.stream || '')) return false;
  const l = licenseOf(t);
  return Boolean(l && !l.nc);
}
