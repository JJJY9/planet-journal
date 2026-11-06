// 翻页音效开关与音频上下文测试（模拟 wx 运行环境）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const storage = {};
const contexts = [];
globalThis.wx = {
  getStorageSync(key) { return storage[key]; },
  setStorageSync(key, value) { storage[key] = value; },
  createInnerAudioContext() {
    const ctx = {
      src: '',
      volume: 1,
      obeyMuteSwitch: false,
      playCalls: 0,
      stopCalls: 0,
      play() { this.playCalls++; },
      stop() { this.stopCalls++; }
    };
    contexts.push(ctx);
    return ctx;
  }
};

const sound = require('../miniprogram/utils/sound.js');
check('sound default on', sound.isOn() === true);
sound.play();
check('first play creates one context', contexts.length === 1 && contexts[0].playCalls === 1, contexts.length + '/' + (contexts[0] && contexts[0].playCalls));
check('audio source is page turn', contexts[0] && contexts[0].src === '/audio/page-turn.wav' && contexts[0].obeyMuteSwitch === true, contexts[0] && contexts[0].src);
sound.setOn(false);
check('off persists', sound.isOn() === false && storage.pj_sound_on === false);
const calls = contexts[0].playCalls;
sound.play();
check('off does not play', contexts[0].playCalls === calls && contexts[0].stopCalls > 0);
sound.setOn(true);
check('on persists and plays', sound.isOn() === true && storage.pj_sound_on === true && contexts[0].playCalls === calls + 1);
sound.preload();
check('preload reuses context', contexts.length === 1, contexts.length);

delete globalThis.wx;
console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
