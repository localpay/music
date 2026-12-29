// A passive observation of the current authorized direct-audio session.
// Does not launch apps, change browser settings, play media, seek, or use a timer.
export const PROBE_MIN_SECONDS=10;
const same=(a,b)=>Boolean(a&&b&&a.id===b.id&&a.revision===b.revision&&a.rate===b.rate);
function ready(s){
  if(!s?.direct||!s.id)return '직접 재생 가능한 오디오 곡을 먼저 선택하세요.';
  if(!s.playing||!Number.isFinite(s.position)||s.position<0||!Number.isFinite(s.rate)||s.rate<=0)return '오디오를 재생하고 실제 소리가 나오는 상태에서 시작하세요.';
  if(Number.isFinite(s.duration)&&s.duration>0&&s.duration-s.position<(PROBE_MIN_SECONDS+3)*(s.rate||1))return '곡이 거의 끝났어요. 남은 시간이 충분한 곡으로 검사해 주세요.';
  return '';
}
export function createPlaybackProbe({clock=()=>Date.now()}={}){
  let result={phase:'idle',message:'공개 오디오를 재생한 후 진단을 시작하세요.'},start=null,hidden=null;
  const set=(phase,message,extra={})=>{result={phase,message,...extra};return {...result};};
  const invalid=message=>set('inconclusive',message);
  return {
    status:()=>({...result}),
    begin(s){
      start=hidden=null;const issue=ready(s);
      if(issue)return set('not-ready',issue);
      start={...s};return set('waiting','화면을 10초 이상 잠근 뒤 다시 켜세요. 같은 곡의 재생 위치를 비교합니다.');
    },
    hidden(s,reason){
      if(reason!=='visibilitychange'||result.phase!=='waiting')return {...result};
      if(!same(start,s)||ready(s))return invalid('화면을 잠그기 전에 재생 상태가 바뀌었어요. 다시 시작해 주세요.');
      hidden={...s,time:clock()};
      return set('hidden','화면이 숨겨진 동안의 재생을 관찰 중입니다.');
    },
    visible(s){
      if(result.phase!=='hidden'||!hidden)return {...result};
      const elapsed=(clock()-hidden.time)/1000;
      if(!same(hidden,s)||!s.direct||!Number.isFinite(s.position))return invalid('곡이나 재생 설정이 바뀌어 같은 오디오를 비교할 수 없어요. 다시 검사해 주세요.');
      if(!Number.isFinite(elapsed)||elapsed<PROBE_MIN_SECONDS)return invalid('숨김 시간이 짧거나 시각이 바뀌었어요. 10초 이상 다시 검사해 주세요.');
      const progress=s.position-hidden.position,expected=elapsed*hidden.rate,tolerance=Math.max(3,expected*0.25);
      const info={elapsed:Math.round(elapsed),progress:Math.round(Math.max(0,progress)*10)/10};
      if(progress<0||progress>expected+tolerance)return set('inconclusive','재생 위치가 크게 달라져 잠금 재생 여부를 판단할 수 없어요.',info);
      if(s.playing&&progress>=expected-tolerance&&progress>0)return set('observed','화면이 숨겨진 동안 재생 위치가 경과 시간에 맞춰 증가했어요. 이 세션에서 이어 재생이 관측됐습니다.',info);
      if(!s.playing||progress<1)return set('interrupted','재생이 멈췄거나 위치가 거의 증가하지 않았어요. 브라우저 배경 재생 및 배터리 설정을 확인하세요.',info);
      return set('partial','일부 재생 위치가 증가했지만 경과 시간보다 짧아요. 네트워크·절전·재생 상태를 다시 확인하세요.',info);
    },
    cancel(){start=hidden=null;return set('idle','진단을 취소했어요. 재생 상태는 변경하지 않았습니다.');}
  };
}
