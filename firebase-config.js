/* ============================================================================
   Firebase 설정 — 여기 한 곳만 채우면 사이트 전체가 실시간으로 동작합니다.
   ----------------------------------------------------------------------------
   지금은 합동 비서실 기본 DB가 연결되어 있습니다.
   다른 DB를 쓰려면 아래 databaseURL만 바꿔서 커밋하면 됩니다.
   (웹페이지 `실시간 DB` 창에서 연결한 값이나 ?db=... 링크가 있으면 그쪽이 우선)
   우선순위: ?db= 링크 → 브라우저 저장값 → 이 파일
   ============================================================================ */

export const FIREBASE_CONFIG = {
  databaseURL: 'https://pickle-office-68ab5-default-rtdb.firebaseio.com'
};

/* 방법 2) Firebase 콘솔이 주는 firebaseConfig 전체를 붙여넣어도 됩니다.
export const FIREBASE_CONFIG = {
  apiKey: '...',
  authDomain: '...',
  databaseURL: 'https://pickle-office-68ab5-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: '...',
  storageBucket: '...',
  messagingSenderId: '...',
  appId: '...'
};
*/
