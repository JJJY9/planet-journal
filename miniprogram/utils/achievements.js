// 旅行成就：护照与「我的」共用
function countNotes(visits) {
  let notes = 0;
  const list = Array.isArray(visits) ? visits : [];
  for (let i = 0; i < list.length; i++) {
    const visit = list[i] || {};
    // 仅空白的备注不算一条（与旅程列表搜索照片备注时的 trim 口径一致）
    if (typeof visit.note === 'string' && visit.note.trim()) notes++;
    const photoNotes = visit.photoNotes && typeof visit.photoNotes === 'object' && !Array.isArray(visit.photoNotes)
      ? visit.photoNotes
      : {};
    const keys = Object.keys(photoNotes);
    for (let j = 0; j < keys.length; j++) {
      const text = photoNotes[keys[j]];
      if (typeof text === 'string' && text.trim()) notes++;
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
    makeBadge('初次出发', '✈', s.countries || 0, 1, '省'),
    makeBadge('五省旅人', '5', s.countries || 0, 5, '省'),
    makeBadge('城市漫游', '◈', s.cities || 0, 10, '城'),
    makeBadge('百城旅人', '100', s.cities || 0, 100, '城'),
    makeBadge('百张照片', '▣', s.photos || 0, 100, '张'),
    makeBadge('影音手账', '▶', s.videos || 0, 1, '段'),
    makeBadge('十段旅程', '✦', (visits || []).length, 10, '段'),
    makeBadge('手账作者', '✎', notes, 10, '条'),
    makeBadge('走遍中国', '34', s.countries || 0, 34, '省')
  ];
}

module.exports = { countNotes, buildBadges };
