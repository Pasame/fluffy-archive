'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const finderFor = require('../site/archive-finder.js');
const calendar = require('../site/calendar-window.js');
const { renderDetails, renderRow } = require('../site/calendar.js');
const { guideLinks, gearDictionary, searchEvents } = require('../site/search-directory.cjs');
const { previewFor, withPreviews } = require('../site/preview-images.cjs');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Exercise the production name matching rather than a test-only algorithm.
let normalize, matches;
const env = {
  window: { ArchiveHomeSearch(n, m) { normalize = n; matches = m; } },
  document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
  URLSearchParams,
};
vm.runInNewContext(read('site/app.js'), env);
vm.runInNewContext(read('site/search-directory.generated.js'), env);
const directory = structuredClone(env.window.ArchiveDirectory);
const html = require('./helpers/search-page.cjs').searchPage();
const home = read('index.html');
const events = JSON.parse(html.match(/data-search-events>(.*?)<\/script>/s)[1]);
const schedule = JSON.parse(home.match(/id="game-calendar-data">(.*?)<\/script>/s)[1]);
const now = Date.parse('2026-12-20T05:30:00+09:00');
const finder = finderFor(directory, normalize, matches, calendar, events);
const search = (text, game, kind, quick = true) => finder.find(finder.parse(text, game, kind), quick, now);
const label = id => directory.games.find(g => g.id === id).label;

test('게임 이름·약칭·초성·띄어쓰기를 함께 찾으며 충돌한 게임이나 종류는 섞지 않는다', () => {
  for (const q of ['붕스 카프카','카프카 붕스','카프카 붕괴: 스타레일','HSR 카프카','ㅂㅅ 카ㅍㅋ','스타레일 ㅋㅍㅋ']) {
    assert.equal(search(q)[0].href, 'guides/hsr-kafka/index.html', q);
  }
  for (const q of ['카프카','ㅋㅍㅋ','카ㅍㅋ']) {
    assert.deepEqual(search(q).slice(0,2).map(r => r.game), ['hsr','zzz'], q);
  }
  assert.ok(!matches(normalize('커프카'), normalize('카ㅍㅋ')));
  assert.equal(search('아하')[0].href,'guides/hsr-aha/index.html');
  assert.equal(search('ㅇㅎ')[0].kind,'character');
  assert.equal(search('젠존제 로빈', 'hsr').length, 0);
  assert.equal(search('로빈 디스크', 'hsr').length, 0);
  assert.equal(search('젠존제 방부', 'zzz', 'character', false).length, 0);
  assert.equal(search('실팰 신데렐라 종결').length, 0);
  assert.equal(search('젠존제 카프카 파티').length, 0);
  assert.equal(search('https://unknown.test/a?b=1').length, 0);
});

test('게임 초성에 가려진 별칭은 실제 안내·육성 재료·파티를 유지한다', () => {
  const matches = search('ㅇㅎ 재료');
  for (const [id,href] of [['hsr','tools/materials/index.html?game=hsr&member=1511'],['nte','tools/materials/index.html?game=nte']]) {
    const hit = matches.find(row=>row.href===href);
    assert.equal(hit?.gameImage,directory.games.find(g=>g.id===id).image);
    assert.deepEqual(search('ㅇㅎ 재료',id).map(row=>row.href),[href]);
  }
  assert.equal(search('ㅇㅎ 전광')[0].href,'guides/hsr-aha/index.html#cones');
  assert.equal(search('환척자')[0].href,'guides/hsr-trailblazer-elation/index.html');
  assert.equal(search('삼칠이').filter(row=>row.game==='hsr' && row.kind==='character').length,2);
  assert.equal(search('젠존제 환척자').length,0);
  for (const [game,terms] of directory.parties) {
    for (const alias of terms) {
      const link = search(label(game)+' '+alias).find(row=>row.kind==='party');
      assert.equal(link?.href,'games/'+game+'/index.html?view=party&pq='+encodeURIComponent(alias),alias);
    }
  }
});

test('고돌파 에코·돌파 단계·방부·재료는 실제로 선택 가능한 항목만 연다', () => {
  for (const quick of [true,false]) {
    const link = query => search(query,'','',quick)[0]?.href;
    assert.equal(link('금희 44111'),'games/wuwa/characters/jinhsi/index.html?build=sonata-5-44111#equipment');
    assert.equal(link('금희 에코 43311'),'games/wuwa/characters/jinhsi/index.html?build=sonata-5#equipment');
    assert.equal(link('금희 42221'),'games/wuwa/characters/jinhsi/index.html');
    assert.equal(link('아하 2돌'),'guides/hsr-aha/index.html?upgrade=2#eidolons');
    assert.equal(link('아하 8돌'),'guides/hsr-aha/index.html');
    assert.equal(link('레미엘 방부'),'games/zzz/agents/1581/index.html#recommended-teams');
    assert.equal(link('휴대용 베어링'),'tools/materials/index.html?game=genshin&material='+encodeURIComponent('휴대용 베어링'));
    assert.equal(link('젠존제 휴대용 베어링'),undefined);
    for (const [stage,expected] of [['M2',['zzz']],['E2',['hsr']],['2돌',['hsr','zzz']]]) {
      assert.deepEqual(search('카프카 '+stage,'','',quick).map(row=>row.game),expected);
    }
  }
  assert.deepEqual(directory.materials,require('../site/materials.js').materialDirectory(require('../site/materials.json')));
  for (const [game,name] of directory.materials) {
    const href = 'tools/materials/index.html?game='+game+'&material='+encodeURIComponent(name);
    assert.ok(search(name,game).some(hit=>hit.href===href),game+' · '+name);
  }
});

test('리딤은 전체 코드가 맞아야 하며 교환 링크는 개시부터 마감 직전까지만 제공한다', () => {
  for (const [game,code,start,end,date,url] of directory.codes) {
    const query = finder.parse(code.toLowerCase(),game);
    const hit = time => finder.find(query,true,time)[0];
    const active = hit(start || (end ? end-1 : now));
    assert.equal(active?.title,code);
    assert.equal(active.timing.split(' · ')[0],date === '??/??' ? '기한 미공개' : '~'+date);
    assert.equal(active.href,url || 'index.html?redeem='+game+'#redeem-codes');
    if (start) {
      assert.equal(hit(start-1).external,false);
      assert.match(hit(start-1).timing,/시작 전$/);
    }
    if (end) {
      assert.equal(hit(end).external,false);
      assert.match(hit(end).timing,/종료$/);
    }
  }
  assert.match(search('GENSHINGIFT')[0].info,/원신 · ~영구 · 공식 교환/);
  assert.ok(search('Anastasya').some(hit=>hit.kind==='character' && hit.title==='아나스타샤'));
  assert.match(search('STARRAILGIFT')[0].href,/^https:\/\/hsr\.hoyoverse\.com\/gift\?code=STARRAILGIFT$/);
  for (const text of ['STARRAILGIF','STARRAILGIFT값','원신 STARRAILGIFT','STARRAIL-GIFT']) {
    assert.ok(!search(text).some(hit=>hit.external),text);
  }
});

test('캐릭터 검색과 세부 항목은 해당 게임의 실제 공략 목차로, 재료는 실제 인물로 연결한다', () => {
  const materials = JSON.parse(read('tools/materials/index.html').match(/data-material-data>(.*?)<\/script>/s)[1]);
  const seen = new Set();
  for (const [game, kind, name, href, image, , layout, member, options = {}] of directory.pages) {
    if (kind !== 'character') continue;
    seen.add(game);
    const query = label(game) + ' ' + name;
    assert.ok(search(query).some(item => item.href === href && item.image === image), query);
    const profile = read(href);
    const hero = profile.match(/<img class="profile-portrait"[^>]*>/)?.[0] || '';
    assert.ok(hero.includes('/' + image + '"'), '검색과 상세 첫 얼굴 ' + href);
    assert.doesNotMatch(hero, /loading="lazy"/, href);
    const links = guideLinks(profile);
    assert.deepEqual(links.sections, directory.layouts[layout], href);
    assert.deepEqual(links.options, options, href);
    assert.equal(links.member, member, href);
    if (member) {
      assert.ok(materials[game].people[member] && materials[game].characters[member], href);
      assert.ok(search(query + ' 재료').some(item => item.href === 'tools/materials/index.html?game=' + game + '&member=' + member), href);
    }
    for (const [id, part] of links.sections) {
      assert.ok(profile.includes('id="' + id + '"'), href + '#' + id);
      // Preview article headings can include whole sentences.
      if (id.startsWith('section-')) continue;
      assert.ok(search(query + ' ' + part).some(item => item.href === href + '#' + id), query + ' ' + part);
    }
  }
  assert.deepEqual(seen, new Set(directory.games.map(item => item.id)));
});

test('장비 이름은 같은 게임의 역검색으로 연결하며 추천 인원에서 미출시 정보를 구분한다', () => {
  for (const [game, name, id, , , count, previews, pickupOnly] of directory.gear) {
    const link = 'tools/' + game + '-equipment/index.html?equipment=' + encodeURIComponent(id);
    const target = search(label(game) + ' ' + name).find(result => result.href === link);
    assert.ok(target,link);
    assert.equal(target.info.includes('픽업 정보만'),Boolean(pickupOnly),name);
    assert.ok(count >= 0 && previews >= 0);
  }
  const tokens = JSON.parse(html.match(/data-search-gear-tokens>(.*?)<\/script>/s)[1]);
  for (const [, packed] of html.matchAll(/data-search-gear="([^"]+)"/g)) {
    for (const [name, suffix] of JSON.parse(packed)) {
      assert.ok(tokens[name]);
      assert.match(tokens[suffix], /^[?#]/);
    }
  }
  const dict = gearDictionary();
  assert.deepEqual(dict.pack([['같은 이름', '?a'],['같은 이름', '?b']]), [[0,1],[0,2]]);
  assert.deepEqual(dict.values, ['같은 이름', '?a', '?b']);
});

test('계산기·일정·리딤·엔드 콘텐츠는 게임 문맥과 실제 목적지를 유지한다', () => {
  for (const game of directory.games) {
    assert.equal(search(game.label + ' 천장')[0].href, 'tools/gacha/index.html?game=' + game.id);
    assert.equal(search('리딤코드 ' + game.label)[0].href, 'index.html?redeem=' + game.id + '#redeem-codes');
    assert.equal(search(game.label + ' 픽업')[0].href, 'index.html?schedule=' + game.id + '&category=pickup#calendar-title');
    assert.ok(read('games/' + game.id + '/index.html').includes('href="../../tools/index.html?game=' + game.id + '"'));
  }
  assert.equal(search('명조 장비')[0].href, 'tools/wuwa-equipment/index.html');
  assert.equal(search('젠레스 W엔진')[0].href, 'tools/zzz-equipment/index.html');
  assert.equal(search('아하 속도')[0].href, 'tools/aha/index.html');
  assert.equal(search('강습전')[0].href, 'games/zzz/endgame/index.html#assault');
  assert.equal(search('명조 금희 속도').length, 0);
  assert.equal(search('원신 공식행사')[0].href, 'index.html?category=offline#calendar-title');
  for (const [game, name, short, route] of directory.endgames) {
    for (const term of [name, short]) assert.equal(search(label(game) + ' ' + term)[0].href, route);
    const [file, id] = route.split('#');
    assert.ok(read(file).includes('data-mode="' + id + '"'), route);
  }
});

test('일정만 검색하면 6주 내 모든 개별 항목이 마감순이며 게임과 종류를 교차 적용한다', () => {
  const reviewed = calendar.stamp(schedule.checkedAt);
  const all = (q = '', game = '') => finder.schedules(finder.parse(q, game, 'schedule'), reviewed);
  const ids = hits => hits.map(item => new URL(item.href, 'https://test.invalid').searchParams.get('calendarEvent'));
  const rows = calendar.activeSchedules(schedule.events, calendar.windowFor(reviewed));
  assert.deepEqual(ids(all()), rows.map(row => row.id));
  for (const {id} of directory.games) {
    assert.deepEqual(ids(all('', id)), rows.filter(row => row.game === id).map(row => row.id));
    assert.deepEqual(ids(all('픽업', id)), rows.filter(row => row.game === id && row.type === 'gacha').map(row => row.id));
  }
  assert.equal(all('젠존제 카프카', 'hsr').length, 0);
  const current = rows.filter(row => row.type === 'gacha' && row.game === 'hsr' && row.version === '4.8').map(row => row.id);
  assert.ok(current.length);
  for (const q of ['붕스 4.8 픽업', '스타레일 V4.8버전 픽업', 'HSR ４.８픽업']) {
    assert.deepEqual(ids(all(q)), current, q);
    assert.equal(finder.find(finder.parse(q), true, reviewed)[0].href, all(q)[0].href);
  }
  assert.equal(all('붕스 4.80 픽업').length, 0);
  assert.equal(all('엘렌', 'hsr')[0].href,'index.html?calendarEvent=hsr-48-ellen#calendar-title');
  assert.match(all('무명의 공훈')[0].timing,/2\/1 04:59/);
  assert.ok(!all('Discord', 'hsr').some(e => e.href.includes('hsr-47-discord-quest')));
  const prior = finderFor(directory, normalize, matches, calendar, searchEvents(schedule.events, '2026-12-20'));
  const onDec20 = q => prior.schedules(prior.parse(q, 'hsr', 'schedule'), now);
  assert.match(onDec20('무명의 공훈')[0].timing,/12\/21/);
  assert.match(onDec20('Discord').find(e => e.href.includes('discord-quest')).timing, /수령 12\/21/);
});

test('작은 이미지가 원본과 같은 카드를 가리키며 하위·오프라인 경로가 유효하다', () => {
  const env = { window:{} };
  vm.runInNewContext(read('site/preview-images.generated.js'), env);
  const path = 'site/assets/hsr/characters/1511.png';
  assert.equal(previewFor('https://test.invalid/' + path), '');
  for (const prefix of ['', '../', '../../../']) {
    const local = previewFor(prefix + path);
    assert.match(local.slice(prefix.length), /^site\/previews\/[a-f0-9]{20}\.webp$/);
    assert.equal(local, env.window.ArchivePreview(prefix + path));
    assert.equal(local, prefix + previewFor(path));
    const img = '<img src="' + prefix + path + '" alt="">';
    const tag = withPreviews(img);
    assert.equal(tag, img.slice(0, -1) + ' srcset="' + local + '">');
    assert.equal(tag, withPreviews(tag));
  }
  for (const tag of ['<img src="site/favicon.svg">', '<img src="https://test.invalid/' + path + '">']) {
    assert.equal(withPreviews(tag), tag);
  }
  for (const tag of home.matchAll(/<img\b[^>]+>/g)) {
    const local = previewFor(tag[0].match(/\ssrc="([^"]+)"/)?.[1]);
    if (local) assert.ok(tag[0].includes('srcset="' + local + '"'));
  }
});

test('열어 둔 일정은 구매 기한·자정에 갱신하고 숨겨진 탭에서는 대기한다', () => {
  let time = calendar.stamp('2026-12-19T12:00:00+09:00'), task;
  const calls = [], handlers = {};
  const listen = (key, fn) => { handlers[key] = fn; };
  const env = {
    window: { document: { hidden:false, addEventListener:listen }, addEventListener:listen },
    Date:class extends Date { static now() { return time; } },
    setTimeout(fn, delay) { task = { fn, at:time + delay }; return 1; },
    clearTimeout() { task = null; },
  };
  vm.runInNewContext(read('site/calendar-window.js'), env);
  const event = { start:'2026-12-01', end:'2026-12-22T12:01:00+09:00',
    webPurchaseEnd:'2026-12-19T12:02:00+09:00', purchaseEnd:'2026-12-19T12:03:00+09:00' };
  env.window.ArchiveCalendarWindow.watchTimes([event], range => calls.push(range.now));
  handlers.pageshow();
  assert.equal(calls.length, 1);
  for (const value of [event.webPurchaseEnd, event.purchaseEnd, '2026-12-20']) {
    time = task.at;
    assert.ok(time >= calendar.stamp(value) && time < calendar.stamp(value) + 100, value);
    task.fn();
    assert.equal(calls.at(-1), time);
  }
  env.window.document.hidden = true;
  handlers.visibilitychange();
  assert.equal(task, null);
  time = calendar.stamp(event.end);
  env.window.document.hidden = false;
  handlers.visibilitychange();
  assert.equal(calls.at(-1), time);
});

test('취소된 구매·수령만 제외하고 참여 기간과 다른 마감은 유지한다', () => {
  const row = { id:'hold', title:'공훈', game:'hsr', type:'pass', start:'2026-12-01',
    end:'2026-12-22T05:00:00+09:00', purchaseEnd:'2026-12-22T04:00:00+09:00',
    webPurchaseEnd:'2026-12-21T05:00:00+09:00', redemptionEnd:'2026-12-22T13:00:00+09:00',
    cancelledParts:['webPurchaseEnd','redemptionEnd'] };
  const details = renderDetails(row, schedule.games, calendar.windowFor(now));
  assert.match(details, /구매 마감 12\/22 03:59/);
  assert.doesNotMatch(details, /웹 구매|수령 마감/);
  const { partsFor } = require('../site/calendar-tools.js');
  assert.deepEqual(partsFor(row,now).map(p => p.id), ['start','end','purchaseEnd']);
  assert.equal(calendar.linkedEvent(row,calendar.stamp(row.end)), row);
});

test('홈과 통합 검색은 동일한 회차와 시각을 사용하고 종료·취소·검증 대기 픽업은 추천하지 않는다', () => {
  assert.deepEqual(events, JSON.parse(JSON.stringify(searchEvents(schedule.events, schedule.checkedAt))));
  const ids = (rows, range) => calendar.activeSchedules(rows, range).map(row => row.id);
  for (let day = 0; day < 43; day++) {
    const range = calendar.windowFor(calendar.stamp(schedule.checkedAt) + day * calendar.DAY);
    assert.deepEqual(ids(events, range), ids(schedule.events, range));
  }
  const row = { game:'hsr', id:'test', type:'gacha', start:'2026-12-15', end:'2026-12-21T05:00:00+09:00',
    title:'시험 워프', pickups:[{name:'에이언즈★아하'}] };
  const cutoff = calendar.stamp(row.end);
  const api = finderFor(directory, normalize, matches, calendar, [row, {...row,id:'cancelled',cancelled:true},
    {...row,id:'unknown',end:null,endUnknown:true,checkedAt:'2026-12-20'}]);
  const query = api.parse('아하 픽업');
  const live = api.find(query, true, cutoff - 1);
  assert.equal(live.length, 1);
  assert.equal(live[0].href,'index.html?calendarEvent=test#calendar-title');
  assert.equal(live[0].timing,'~12/21 04:59');
  assert.equal(api.find(query, true, cutoff).length,0);
  assert.equal(api.find(api.parse('젠존제 아하 픽업'),true,cutoff - 1).length,0);
});

test('마감 질의는 가장 이른 실제 픽업부터 보여 주고 체험이나 종료된 일정을 구별한다', () => {
  const row = {game:'hsr',type:'gacha',start:'2026-12-15',title:'아하 워프',pickups:[{name:'에이언즈★아하'}]};
  const api = finderFor(directory,normalize,matches,calendar,[
    {...row,id:'second',title:'아하 복각',end:'2026-12-23T16:00:00+09:00'},
    {...row,id:'trial',type:'event',title:'아하 체험',pickups:[],end:'2026-12-20T12:00:00+09:00'},
    {...row,id:'first',end:'2026-12-21T05:00:00+09:00'},
    {...row,id:'closed',end:'2026-12-20T05:00:00+09:00'},
  ]);
  for (const text of ['아하 마감','아하 픽업','아하 언제까지','아하 끝나는 날','붕스 아하 종료일']) {
    const links = api.find(api.parse(text),true,now);
    assert.deepEqual(links.map(hit=>hit.href),['first','second'].map(id=>'index.html?calendarEvent='+id+'#calendar-title'),text);
    assert.equal(links[0].timing,'~12/21 04:59',text);
    assert.match(links[1].title,/복각$/);
  }
  assert.equal(api.find(api.parse('아하 체험 마감'),true,now)[0].href,'index.html?calendarEvent=trial#calendar-title');
});

test('보상 전체의 동일한 조건만 한 번으로 합치며 개별 조건은 각 보상에 남긴다', () => {
  const details = notes => renderDetails({type:'event',game:'hsr',id:'test',title:'보상',start:'2026-12-20',end:'2026-12-21',
    rewards:notes.map((note,i) => ({name:'테스트 '+i,quantity:1,note}))},directory.games,calendar.windowFor(now));
  const one = details(['공통 조건','공통 조건']);
  assert.equal(one.match(/공통 조건/g).length,1);
  assert.equal(one.match(/테스트 /g).length,2);
  const different = details(['개별 조건','개별 조건','다른 조건']);
  assert.equal(different.match(/개별 조건/g).length,2);
  assert.match(different,/다른 조건/);
});

test('일정 행에는 수량과 확인 범위를 함께 남기고 추첨 보상을 확정 보상과 구별한다', () => {
  const event = {type:'event',game:'hsr',id:'sample',title:'합산',start:'2026-12-19',end:'2026-12-23'};
  const row = prizes => renderRow({...event, rewards:prizes}, calendar.windowFor(now), directory.games);
  const subtotal = row([{name:'성옥 (확인분)',quantity:1200},{name:'티켓',quantity:null}]);
  assert.match(subtotal, /aria-label="[^"]*성옥 \(확인분\) × 1,200 외 1종"/);
  assert.match(subtotal, /data-more="\+1종" data-qualified/);
  assert.match(subtotal, /<\/span> \(확인분\) <b>× 1,200/);
  assert.match(subtotal, /수량 미확인/);
  assert.match(row([{name:'성옥',quantity:60,note:'추첨 1인'}]), /추첨 <b>× 60/);
  assert.doesNotMatch(row([{name:'보상 2배',quantity:null}]), /수량 미확인|× 0/);
});
