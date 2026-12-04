// 휴대폰에서도 PC 와 같은 화면(해상도)으로 — <head> 에서 가장 먼저 실행 (일반 스크립트)
// 가로: 뷰포트 너비를 '논리 높이 720' 이 되게 잡아 PC 화면을 그대로 축소해 보여 준다
//       (게임 화면은 높이 기준으로 그리므로 PC 와 같은 시야 · 같은 UI 배치 · 미디어쿼리도 PC 기준)
// 세로: PC 화면이 안 들어가므로 '가로로 돌려 주세요' 안내 + '세로(모바일 화면)로 할게요' 선택
// 선택은 localStorage 'cocobi.view' ('pc' | 'mobile') 에 남고, 메뉴의 화면 버튼으로 바꿀 수 있다
(() => {
  const LOGICAL_H = 720;
  const KEY = 'cocobi.view';
  const q = new URLSearchParams(location.search);
  const phone = q.has('phone') || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);
  const root = document.documentElement;
  const meta = document.querySelector('meta[name=viewport]');
  const DEVICE = 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no';
  const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const api = { phone, mode: () => (get() === 'mobile' ? 'mobile' : 'pc'), set: () => {}, apply: () => {} };
  window.cocobiView = api;
  if (!phone || !meta) return;
  root.classList.add('phone');
  let aspect = 0;
  const land = () => (screen.orientation?.type ? screen.orientation.type.startsWith('landscape') : matchMedia('(orientation: landscape)').matches);
  function apply() {
    const pc = api.mode() === 'pc', L = land();
    root.classList.toggle('portrait', !L);
    root.classList.toggle('mobileview', !pc);
    root.classList.toggle('pcview', pc && L);
    if (pc && L) {
      // 실제 보이는 화면 비율 (뷰포트를 바꿔도 비율은 그대로라 언제 재도 같다)
      const vv = window.visualViewport;
      const w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
      if (w > h) aspect = w / h;
      const W = Math.round(LOGICAL_H * (aspect || Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height)));
      const s = (Math.max(screen.width, screen.height) / W).toFixed(4);
      meta.content = `width=${W}, initial-scale=${s}, minimum-scale=${s}, maximum-scale=${s}, viewport-fit=cover, user-scalable=no`;
    } else if (meta.content !== DEVICE) meta.content = DEVICE;
  }
  api.apply = apply;
  api.set = (m) => { try { localStorage.setItem(KEY, m); } catch {} aspect = 0; apply(); setTimeout(apply, 250); };
  apply();
  // 돌리면 다시 맞춘다 (회전 직후엔 크기가 덜 바뀌어 있을 수 있어 한 번 더)
  const again = () => { aspect = 0; root.classList.contains('pcview') && (meta.content = DEVICE); setTimeout(apply, 120); setTimeout(apply, 500); };
  screen.orientation?.addEventListener?.('change', again);
  window.addEventListener('orientationchange', again);
  // 세로 안내
  document.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div');
    d.id = 'rotate-hint';
    d.innerHTML = '<div class="rh-phone"><i></i></div><b>휴대폰을 가로로 돌려 주세요</b><p>PC 와 똑같은 화면으로 플레이해요</p><button type="button">세로(모바일 화면)로 할게요</button>';
    d.querySelector('button').onclick = () => api.set('mobile');
    document.body.append(d);
  });
})();
