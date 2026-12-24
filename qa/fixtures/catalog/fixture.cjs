const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const image = 'site/assets/catalog-fixture/mark.svg';
const source = (key, label = '등록 시험 자료') => [{ label, url: `https://catalog-fixture.example/${key}` }];
const buildArt = (build, index) => `site/assets/catalog-fixture/${build}-${index + 1}.svg`;

function makeCatalog() {
  const slots = [
    { id: 'main', label: '메인 에코' }, { id: 'first', label: '에코 2' }, { id: 'second', label: '에코 3' },
    { id: 'third', label: '에코 4' }, { id: 'fourth', label: '에코 5' },
  ];
  const profile = (id, name, day, element, weapon, rarity, role) => ({
    id, name, released: `2025-07-${day}`, element, path: weapon, rarity, summary: `${name} 가상 등록 실험`,
    portrait: image, role, sources: source(`profiles/${id}`),
  });
  const lead = profile('test-needle', '나침 반주', '21', 'fixture-light', 'fixture-sword', 'five', '필드 공격');
  lead.aliases = ['침반', 'Needle Cue'];
  lead.tags = ['격리 시험'];
  lead.weapons = [
    { id: 'fixture-weapon', name: '등록 시험 직검', image, rank: '5성', kind: '전용',
      ownerId: lead.id, reason: '가상의 전용 효과를 설명합니다.', detail: '시험 효과만 있습니다.', sources: source('weapon') },
    { id: 'fixture-common', name: '대체 직검', image, rank: '4성', kind: '대체', reason: '보유 시 대체합니다.', sources: source('weapon-common') },
  ];
  lead.builds = [
    { id: 'damage', name: '필드 피해 세팅', reason: '가상 대표 세팅', sources: source('equipment-damage'),
      slots: slots.map((slot, i) => ({ id: slot.id, name: i ? `시험 에코 ${i + 1}` : '가상 메아리', image: buildArt('damage', i),
        mainStat: i ? '공격력' : '치명타 피해', substats: ['치명타 확률'], cost: [4, 3, 3, 1, 1][i] })),
      targetStats: [{ name: '치명타 피해', recommended: '200%', final: '240%',
        condition: '가상 전투 진입 전', notes: { final: '이 예시만 적용' }, calculated: ['final'],
        sources: source('stats-damage', '피해 목표 근거') }],
    },
    { id: 'rotation', name: '공명 회전 세팅', reason: '별개의 시험 세팅', sources: source('equipment-rotation'),
      slots: slots.map((slot, i) => ({ id: slot.id, name: `회전 에코 ${i + 1}`, image: buildArt('rotation', i),
        mainStat: i ? '공격력' : '공명 효율', cost: [4, 3, 3, 1, 1][i] })),
      targetStats: [{ name: '공명 효율', recommended: '130%', sources: source('stats-rotation', '회전 목표 근거') }],
    },
  ];
  lead.skills = {
    skills: [{ key: 'entry', label: '가상 진입', tier: 1 }, { key: 'exit', label: '가상 교대', tier: 1 }],
    flows: [{ name: '변주에서 반주로', steps: [{ key: 'entry', label: '변주 스킬로 진입' },
      { key: 'exit', label: '반주 스킬로 교대', condition: '협주 에너지 충전 뒤' }] }],
    sources: source('skills'),
  };
  lead.upgrades = [{ id: 'chain-1', label: '1돌', name: '시험 체인', summary: '가상 전환 조건',
    detail: '이 설정은 실제 게임 수치가 아닙니다.', recommended: true, sources: source('chain') }];
  const hitter = profile('test-echo', '물결 변주', '20', 'fixture-wave', 'fixture-pistol', 'four', '보조 피해');
  const helper = profile('test-rest', '차분 협주', '19', 'fixture-wave', 'fixture-pistol', 'four', '교대 지원');
  const members = [{ id: lead.id, role: '필드 공격' }, { id: hitter.id, role: '보조 피해' }, { id: helper.id, role: '교대 지원' }];
  return {
    schemaVersion: 1, game: 'wuwa', teamSize: 3, costLabel: 'COST', slots,
    facets: {
      element: { label: '공명 속성', values: [{ id: 'fixture-light', label: '가상 회절', icon: image }, { id: 'fixture-wave', label: '가상 응결' }] },
      path: { label: '무기 종류', values: [{ id: 'fixture-sword', label: '가상 직검' }, { id: 'fixture-pistol', label: '가상 권총' }] },
      rarity: { label: '희귀도', values: [{ id: 'five', label: '5성', icon: image }, { id: 'four', label: '4성' }] },
    },
    labels: { weapons: '추천 무기', equipment: '추천 에코', stats: '목표 스탯',
      operations: '기본 운영', upgrades: '공명 체인', teams: '추천 편성' },
    icons: { entry: { path: image, sources: source('icons') }, exit: { path: image } },
    characters: [lead, hitter, helper],
    teams: [
      { id: 'fixture-trio', name: '변주 · 반주 시험 편성', scope: 'general', reason: '세 시험 멤버의 원본 순서를 유지합니다.', members, sources: source('team') },
      { id: 'fixture-phase', name: '시험 장면 전용 편성', scope: 'scenario', condition: '가상 시험 장면에서만',
        reason: '조건을 별도로 설명합니다.', members: [members[2], members[0], members[1]], sources: source('scenario') },
    ],
  };
}

function installFixture(root, data = makeCatalog()) {
  const destination = path.join(root, 'site', 'game-catalogs', 'wuwa.json');
  const art = path.join(root, image);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.mkdirSync(path.dirname(art), { recursive: true });
  const draw = (file, shade) => fs.writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><circle cx="2" cy="2" r="1" fill="${shade}"/></svg>\n`);
  draw(art, '#565');
  for (const build of ['damage', 'rotation']) for (let index = 0; index < 5; index++) {
    draw(path.join(root, buildArt(build, index)), `#${build === 'damage' ? '8' : '2'}${index + 2}b`);
  }
  fs.writeFileSync(destination, JSON.stringify(data, null, 2));
  return destination;
}

function createTemporaryRoot() {
  const parent = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'fluffy-registration-'));
  const cleanup = () => {
    const absolute = path.resolve(root);
    if (path.dirname(absolute) !== parent || !/^fluffy-registration-[a-z0-9]+$/i.test(path.basename(absolute))) {
      throw new Error('시험용 임시 폴더 경계를 확인할 수 없습니다.');
    }
    fs.rmSync(absolute, { recursive: true, force: true });
  };
  return { root, cleanup };
}

function copyFiles(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const item of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, item.name);
    const to = path.join(destination, item.name);
    if (item.isDirectory()) copyFiles(from, to);
    else if (item.isFile()) fs.writeFileSync(to, fs.readFileSync(from));
  }
}

function prepareCatalogFixture() {
  const temporary = createTemporaryRoot();
  try {
    const repository = path.resolve(__dirname, '../../..');
    const data = makeCatalog();
    copyFiles(path.join(repository, 'site'), path.join(temporary.root, 'site'));
    const registration = installFixture(temporary.root, data);
    // The isolated site also renders the calculator bridge and the target roster.
    for (const file of ['engine.js', 'state.js']) {
      fs.copyFileSync(path.join(repository, file), path.join(temporary.root, file));
    }
    const costFile = path.join(temporary.root, 'site', 'materials.json');
    const costs = JSON.parse(fs.readFileSync(costFile, 'utf8'));
    costs.wuwa = { caps:[20,40], characters:Object.fromEntries(data.characters.map(c=>[c.id,[['시험 재료',3]]])) };
    fs.writeFileSync(costFile, JSON.stringify(costs));
    // Replacing the entire roster also removes its real pickup relationships.
    const calendarFile = path.join(temporary.root, 'site', 'calendar.json');
    const calendar = JSON.parse(fs.readFileSync(calendarFile, 'utf8'));
    calendar.events = calendar.events.filter(e => !(e.game === 'wuwa' && e.type === 'gacha'));
    fs.writeFileSync(calendarFile, JSON.stringify(calendar));
    const { buildArchive } = require('../../../site/build.cjs');
    const art = JSON.parse(fs.readFileSync(path.join(repository, 'art.json'), 'utf8'));
    buildArchive(temporary.root, art);
    return { ...temporary, data, registration };
  } catch (error) {
    temporary.cleanup();
    throw error;
  }
}

module.exports = { installFixture, makeCatalog, image, createTemporaryRoot, prepareCatalogFixture };
