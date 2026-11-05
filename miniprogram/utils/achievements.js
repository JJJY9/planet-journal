// 旅行成就：护照页与护照海报共用
function countNotes(visits) {
  let notes = 0;
  const list = Array.isArray(visits) ? visits : [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].note) notes++;
    const photoNotes = list[i].photoNotes || {};
    const keys = Object.keys(photoNotes);
    for (let j = 0; j < keys.length; j++) {
      if (photoNotes[keys[j]]) notes++;
    }
  }
  return notes;
}

function buildBadges(stats, visits) {
  const s = stats || {};
  const notes = countNotes(visits);
  const makeBadge = (name, icon, current, target, unit) => ({
    name: name,
    icon: icon,
    hint: current >= target ? '已解锁' : current + ' / ' + target + ' ' + unit,
    unlocked: current >= target
  });
  return [
    makeBadge('初次出发', '✈', s.countries || 0, 1, '国'),
    makeBadge('十国旅人', '10', s.countries || 0, 10, '国'),
    makeBadge('城市漫游', '◈', s.cities || 0, 10, '城'),
    makeBadge('百城旅人', '100', s.cities || 0, 100, '城'),
    makeBadge('百张照片', '▣', s.photos || 0, 100, '张'),
    makeBadge('影音手账', '▶', s.videos || 0, 1, '段'),
    makeBadge('十段旅程', '✦', (visits || []).length, 10, '段'),
    makeBadge('手账作者', '✎', notes, 10, '条'),
    makeBadge('环球探索', '50', s.countries || 0, 50, '国')
  ];
}

module.exports = { countNotes, buildBadges };
