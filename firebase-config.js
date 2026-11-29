/* ============================================================================
   Firebase 설정 — 여기 한 곳만 채우면 사이트 전체가 실시간으로 동작합니다.
   ----------------------------------------------------------------------------
   방법 1) Database URL만 넣기 (가장 간단)
       export const FIREBASE_CONFIG = {
         databaseURL: 'https://my-office-default-rtdb.firebaseio.com'
       };

   방법 2) Firebase 콘솔이 주는 firebaseConfig 전체 붙여넣기
       export const FIREBASE_CONFIG = {
         apiKey: '...',
         authDomain: '...',
         databaseURL: 'https://my-office-default-rtdb.asia-southeast1.firebasedatabase.app',
         projectId: '...',
         storageBucket: '...',
         messagingSenderId: '...',
         appId: '...'
       };

   null 로 두면 접속할 때 '실시간 DB' 버튼으로 주소를 넣거나,
   데모 모드(가상의 게스트 피클)로 그대로 쓸 수 있습니다.
   웹페이지의 `실시간 DB` 창에서 연결한 값은 브라우저(localStorage)에 저장되고,
   ?db=... 링크로도 연결할 수 있습니다. 우선순위: ?db= → 저장값 → 이 파일.
   ============================================================================ */

export const FIREBASE_CONFIG = null;

/* 예시 (주석을 풀고 주소를 바꿔 쓰세요)
export const FIREBASE_CONFIG = {
  databaseURL: 'https://my-office-default-rtdb.firebaseio.com'
};
*/
