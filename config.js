// 현장조사 지도 설정
// VW_KEY: 브이월드 인증키 (서비스유형 '웹사이트', 서비스URL = 이 페이지 주소로 발급한 키)
//         여기에 넣어 두면 모든 사람이 키 입력 없이 씁니다. 비워 두면 앱의 설정 탭에서 각자 넣습니다.
window.FIELDMAP_CONFIG = {
  VW_KEY: 'CA217D2F-89AA-4C52-8602-97BD571CF1E8',
  DEFAULT_EPSG: 5186,          // 노선 파일 기본 좌표계 (5185 서부, 5186 중부, 5187 동부, 5188 동해)
  START_CENTER: [127.05, 37.70], // 처음 지도 중심 (경도, 위도)
  START_ZOOM: 12,

  // 공유 노선 저장공간: 회사 NAS (같은 폴더의 api.php). NAS에 올릴 때는 'api.php' 그대로 두세요.
  NAS_API: '',

  // (NAS를 안 쓸 때만) 공유 노선 저장공간 Supabase. 두 값을 넣으면 앱에서 올린 노선이 모든 사람에게 보입니다.
  // Supabase 프로젝트 → Project Settings → API 에서 복사
  SUPABASE_URL: 'https://notjrwyhbylyshtfniwc.supabase.co',   // 예: 'https://abcdefgh.supabase.co'
  SUPABASE_KEY: 'sb_publishable_hesBAMgKrbgtp1G5YB2hHQ_sY7KHumE'    // anon public 키 (eyJ... 로 시작하는 긴 값, 또는 sb_publishable_...)
};
