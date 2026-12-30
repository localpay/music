// 내가 만들었거나 초대받아 들어간 방 목록. 이 기기에만 저장
const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
// 고정 방이 먼저 오고, 20개가 넘어도 밀려나지 않음
export const cleanRooms = (v) => (Array.isArray(v) ? v : []).filter((r) => r && CODE.test(r.code)).sort((a, b) => (b.pinned === true) - (a.pinned === true)).slice(0, 20).map((r) => ({ code: r.code, name: String(r.name || '함께 듣는 방').slice(0, 24), mine: r.mine === true, pinned: r.pinned === true, at: Number(r.at) || 0 }));
// 최근에 들어간 방이 맨 앞. 한 번 내가 만든 방으로 기록되면 유지
export function rememberRoom(list, { code, name, mine, pinned }, now = Date.now()) {
  const old = list.find((r) => r.code === code);
  return cleanRooms([{ code, name: name || old?.name, mine: Boolean(mine || old?.mine), pinned: pinned ?? old?.pinned, at: now }, ...list.filter((r) => r.code !== code)]);
}
export function roomText(r, info, here) {
  const who = r.pinned ? (r.mine ? '내 고정 방' : '초대받은 고정 방') : r.mine ? '내가 만든 방' : '초대받은 방';
  if (here) return `${who} · 지금 들어와 있어요`;
  if (!info) return who;
  if (info.failed) return `${who} · 상태를 확인하지 못했어요`;
  return [who, info.count ? `${info.count}명 있음` : '비어 있음', info.title && (info.playing ? `재생 중: ${info.title}` : info.title)].filter(Boolean).join(' · ');
}
