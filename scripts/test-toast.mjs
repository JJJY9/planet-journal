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

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
