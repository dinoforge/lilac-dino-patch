// Test-only Patch 03 candidate helper. Unknown provider labels remain unchanged.
globalThis.__dinoPatch03GenreLabel = (() => {
  const labels = new Map([
    ['action', '액션'], ['adventure', '모험'], ['comedy', '코미디'], ['drama', '드라마'],
    ['fantasy', '판타지'], ['horror', '공포'], ['mystery', '미스터리'], ['romance', '로맨스'],
    ['sci fi', 'SF'], ['slice of life', '일상'], ['sports', '스포츠'], ['supernatural', '초자연'],
    ['psychological', '심리'], ['thriller', '스릴러'], ['music', '음악'], ['mecha', '메카'],
    ['ecchi', '에치'], ['mahou shoujo', '마법소녀'], ['school', '학원'], ['martial arts', '무술'],
    ['isekai', '이세계'], ['shounen', '소년향'], ['shoujo', '소녀향'], ['seinen', '청년향'],
    ['josei', '여성향'], ['harem', '하렘'], ['historical', '시대극'], ['military', '군사'],
    ['demons', '악마'], ['magic', '마법'], ['game', '게임'], ['parody', '패러디'],
    ['police', '경찰'], ['samurai', '사무라이'], ['space', '우주'], ['vampire', '뱀파이어'],
    ['kids', '어린이'], ['dementia', '기괴'], ['super power', '초능력'], ['shounen ai', '소년애'],
    ['shoujo ai', '소녀애'], ['yaoi', 'BL'], ['yuri', '백합'], ['gourmet', '요리'],
    ['avant garde', '아방가르드'], ['award winning', '수상작'], ['boys love', 'BL'],
    ['girls love', 'GL'], ['suspense', '서스펜스'], ['idol', '아이돌'], ['idols', '아이돌'],
    ['survival', '서바이벌'], ['time travel', '시간여행'], ['reincarnation', '환생'],
    ['coming of age', '성장'], ['iyashikei', '힐링'],
  ]);

  return value => {
    if (typeof value !== 'string') return value;
    const key = value.normalize('NFKC').trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
    return labels.get(key) ?? value;
  };
})();
