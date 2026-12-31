// 화면에 나오는 글자만 남긴 웹 글꼴을 만듭니다.

import subsetFont from 'subset-font';

/** 제목과 금액은 주아, 본문은 나눔스퀘어라운드 세 굵기 */
export const FONT_SOURCES = {
  jua: 'node_modules/@expo-google-fonts/jua/400Regular/Jua_400Regular.ttf',
  r: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundR.ttf',
  b: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundB.ttf',
  eb: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundEB.ttf',
};

/**
 * 글자마다 붙은 옛 화면용 모양 보정 명령(힌트)과, 쓰지 않는 다른 모양 글자를 뺍니다.
 * 둘 다 있으면 휴대폰이 받는 글꼴이 1.7배 크고, 브라우저가 글자 크기를 재는 데 두 배 걸렸습니다.
 */
export const webFont = (source, chars, targetFormat = 'woff2') => subsetFont(source, chars, { targetFormat, noHinting: true, keepFeatures: ['kern'] });
