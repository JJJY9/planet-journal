// 批量保存 / 删除结果提示：success 图标只用于 7 字以内标题，其余退回普通提示完整显示
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const toastUtil = require('../miniprogram/utils/toast.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const single = toastUtil.batchResult(3, 0, '张');
check('all saved single digit keeps success icon',
  single.title === '已保存3张' && single.icon === 'success', JSON.stringify(single));

const maxFit = toastUtil.batchResult(123, 0, '张');
check('all saved three digits still fits 7 chars',
  maxFit.title === '已保存123张' && maxFit.icon === 'success', JSON.stringify(maxFit));

const tooLong = toastUtil.batchResult(1234, 0, '张');
check('very large saved count falls back to plain toast',
  tooLong.title === '已保存1234张' && tooLong.icon === 'none', JSON.stringify(tooLong));

const mixed = toastUtil.batchResult(3, 2, '张');
check('mixed result uses plain toast with full text',
  mixed.title === '已保存3张，2张失败' && mixed.icon === 'none', JSON.stringify(mixed));

const noneSaved = toastUtil.batchResult(0, 5, '项');
check('all failed uses plain toast',
  noneSaved.title === '没有保存成功' && noneSaved.icon === 'none', JSON.stringify(noneSaved));

const delLong = toastUtil.success('已删除 12 张');
check('longer delete title falls back to plain icon',
  delLong.title === '已删除 12 张' && delLong.icon === 'none', JSON.stringify(delLong));

const delShort = toastUtil.success('已删除 3 张');
check('delete title fits 7 chars keeps success icon',
  delShort.title === '已删除 3 张' && delShort.icon === 'success', JSON.stringify(delShort));

const empty = toastUtil.success(null);
check('empty title stays plain', empty.title === '' && empty.icon === 'success', JSON.stringify(empty));

// showLoading 标题单行最多 7 字：两位数以内的进度用「保存3/12」，超过两位数改用百分比
check('loading title fits two-digit progress without space',
  toastUtil.loadingTitle(3, 12) === '保存3/12' && toastUtil.loadingTitle(0, 9) === '保存0/9',
  toastUtil.loadingTitle(3, 12));
check('loading title max two-digit total fits 7 chars',
  Array.from(toastUtil.loadingTitle(99, 99)).length === 7,
  toastUtil.loadingTitle(99, 99));
check('loading title switches to percent when text would exceed 7 chars',
  toastUtil.loadingTitle(50, 150) === '保存33%' && toastUtil.loadingTitle(0, 100) === '保存0/100' &&
    toastUtil.loadingTitle(100, 100) === '保存100%',
  JSON.stringify([toastUtil.loadingTitle(50, 150), toastUtil.loadingTitle(0, 100), toastUtil.loadingTitle(100, 100)]));
check('loading title never shows 100% before the last item',
  toastUtil.loadingTitle(199, 200) === '保存99%' && toastUtil.loadingTitle(999, 1000) === '保存99%' &&
    toastUtil.loadingTitle(1, 1000) === '保存0%' && toastUtil.loadingTitle(200, 200) === '保存100%',
  JSON.stringify([toastUtil.loadingTitle(199, 200), toastUtil.loadingTitle(999, 1000), toastUtil.loadingTitle(1, 1000), toastUtil.loadingTitle(200, 200)]));
check('loading title clamps overflow and dirty values',
  toastUtil.loadingTitle(500, 12) === '保存12/12' && toastUtil.loadingTitle(-1, 3) === '保存0/3' &&
    toastUtil.loadingTitle(1, 0) === '保存中' && toastUtil.loadingTitle('x', 'y') === '保存中',
  JSON.stringify([toastUtil.loadingTitle(500, 12), toastUtil.loadingTitle(-1, 3), toastUtil.loadingTitle(1, 0), toastUtil.loadingTitle('x', 'y')]));
for (let total = 1; total <= 300; total++) {
  for (const cur of [0, Math.floor(total / 2), total]) {
    if (Array.from(toastUtil.loadingTitle(cur, total)).length > 7) {
      check('loading title never exceeds 7 chars', false, cur + '/' + total + ' -> ' + toastUtil.loadingTitle(cur, total));
    }
  }
}
check('loading title stays within 7 chars for totals 1..300', true);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
